"""Independent MILP search on the integer model's linear allocation constraints."""
import argparse
import json
import math
from fractions import Fraction as F
from collections import defaultdict
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
import numpy as np
from highspy import Highs, HighsModelStatus, HighsVarType, ObjSense
from oracle_balance import oracle


def matrix(model):
    proto=model.proto
    low=[v.domain[0] for v in proto.variables];high=[v.domain[1] for v in proto.variables]
    assert all(len(v.domain)==2 for v in proto.variables)
    left=[];right=[];starts=[0];columns=[];values=[]
    def append(co,l,u):
        for k,v in co.items():
            if v:
                columns.append(k);values.append(v)
        starts.append(len(columns));left.append(l);right.append(u)
    def literals(items):
        coeff=defaultdict(int);constant=0
        for v in items:
            if v>=0:coeff[v]+=1
            else:coeff[-v-1]-=1;constant+=1
        return coeff,constant
    for c in proto.constraints:
        if c.has_linear():
            a=dict(zip(c.linear.vars,c.linear.coeffs))
            l,u=c.linear.domain
        elif c.has_bool_or():
            a,fix=literals(c.bool_or.literals);l,u=1-fix,math.inf
        else:raise ValueError(c)
        if not c.enforcement_literal:
            append(a,-1e30 if l < -1e17 else l,1e30 if u > 1e17 else u)
            continue
        conditions=list(c.enforcement_literal)
        flags,fixed=literals(conditions)
        maximum=sum(v*(high[k] if v>0 else low[k]) for k,v in a.items())
        minimum=sum(v*(low[k] if v>0 else high[k]) for k,v in a.items())
        for sign,mag,bnd in [(1,max(0,maximum-u),u),(-1,max(0,l-minimum),-l)]:
            if bnd>1e17:continue
            spec=defaultdict(int,{k:sign*v for k,v in a.items()})
            for k,v in flags.items():spec[k]+=mag*v
            append(spec,-1e30,bnd+mag*(len(conditions)-fixed))
    h=Highs();h.setOptionValue('output_flag',False)
    h.addVars(len(low),low,high)
    h.changeColsIntegrality(len(low),np.arange(len(low),dtype=np.int32),[HighsVarType.kInteger]*len(low))
    h.addRows(len(left),left,right,len(columns),starts,columns,values)
    obj=proto.objective;assert obj.scaling_factor==-1 and not obj.offset
    h.changeColsCost(len(obj.vars),list(obj.vars),[-q for q in obj.coeffs])
    h.changeObjectiveSense(ObjSense.kMaximize)
    return h


def work(arg):
    c,dest,seconds,mode=arg
    entries={p.stem.split('-')[1]:json.loads(p.read_text(encoding='utf8')) for p in Path(dest).glob(f"{c['id']:02}-*.json")}
    path=Path(dest)/f"{c['id']:02}-{mode}.json"
    old=entries.get(mode,{})
    if old.get('status')=='OPTIMAL':return
    floor=0;norms=None
    if mode!='energy':
        if entries.get('energy',{}).get('status')!='OPTIMAL':return
        floor=math.ceil(F(entries['energy']['value'])*F(95,100))
    if mode=='balanced':
        if any(entries.get(n,{}).get('status')!='OPTIMAL' for n in ('practice95','target95')):return
        norms=(F(entries['practice95']['value']),F(entries['target95']['value']))
    def value(a):
        if mode=='balanced':
            return (a[1]/norms[0] if norms[0] else 0)+(F(a[2])/norms[1] if norms[1] else 0)
        return F(a[{'energy':0,'practice95':1,'target95':2}[mode]])
    pool=[v['trace'] for v in [*entries.values(),*c['online'].values()] if 'trace' in v]
    if 'intervals' in entries:
        pool.extend(v['trace'] for v in entries['intervals'].values() if isinstance(v,dict) and v.get('trace'))
    feasible=[(value(a),tr) for tr in pool if (a:=oracle.audit(c,tr))[0]>=floor]
    best,trace=max(feasible,key=lambda v:v[0])
    model=oracle.build_model(c,mode,floor,norms,best)
    h=matrix(model.model)
    for key,setting in dict(time_limit=seconds,threads=2,mip_rel_gap=0.,mip_abs_gap=.01).items():
        h.setOptionValue(key,setting)
    idx=[];vals=[]
    for row,meal in zip(model.rows,trace):
        for rid,(choose,alloc) in row.items():
            use=meal[2] if meal and meal[0]==rid else {}
            idx.append(choose.index);vals.append(int(bool(use)))
            for k,v in alloc.items():idx.append(v.index);vals.append(use.get(k,0))
    h.setSolution(len(idx),idx,vals)
    h.run();info=h.getInfo();status=h.getModelStatus()
    assert status!=HighsModelStatus.kInfeasible,(c['id'],mode,status)
    if not math.isfinite(info.mip_dual_bound):return
    # The solver optimizes an integer numerator. Inflate numerical error before
    # rounding to its lattice, and retain the best certified upper bound.
    tol=max(1e-5,8*math.ulp(info.mip_dual_bound))
    bound=math.floor(info.mip_dual_bound+tol)*model.unit
    if old.get('bound') is not None:
        bound=min(bound,F(math.ceil(F(str(old['bound']))/model.unit))*model.unit)
    e,p,t=oracle.audit(c,trace)
    rec=dict(trace=trace,energy=e,practice=str(p),target=t,value=str(best))
    sol=h.getSolution()
    if sol.value_valid and info.primal_solution_status==2:
        import bisect
        exp={k:c['xp'][r['initialLevel']] for k,r in model.rs.items()};trace=[]
        for row in model.rows:
            entry=None
            for rid,(choose,alloc) in row.items():
                if round(sol.col_value[choose.index])==0:continue
                r=model.rs[rid];level=bisect.bisect_right(c['xp'],exp[rid],lo=1)-1
                use={k:round(sol.col_value[v.index]) for k,v in alloc.items() if round(sol.col_value[v.index])}
                e=r['mainEnergy'][level]+sum(n*c['ingredients'][k]['energy'] for k,n in use.items())-r['_oracle'][0]
                if r['main'] and c['levelMode']=='dynamic':exp[rid]+=e
                entry=[rid,e,use]
            trace.append(entry)
        e,p,t=oracle.audit(c,trace)
        v=value((e,p,t))
        if v>best:rec.update(trace=trace,energy=e,value=str(v),target=t,practice=str(p))
    assert F(rec['value'])<=bound,(c['id'],mode,bound,rec['value'])
    rec.update(bound=float(bound),seconds=round(h.getRunTime(),2),floor=floor,norms=[str(x) for x in norms] if norms else None,
               status='OPTIMAL' if F(rec['value'])==bound else 'FEASIBLE')
    oracle.save(path,rec)
    print(mode,'MIP',c['id'],rec['status'],rec['value'],float(bound),flush=True)


if __name__=='__main__':
    p=argparse.ArgumentParser()
    p.add_argument('input');p.add_argument('directory')
    p.add_argument('--seconds',type=int,default=60);p.add_argument('--jobs',type=int,default=2)
    p.add_argument('--modes',default='energy,practice95,target95,balanced')
    a=p.parse_args()
    oracle.check_inputs(a.input,a.directory)
    with ProcessPoolExecutor(a.jobs) as pool:
        for mode in a.modes.split(','):
            list(pool.map(work,[(c,a.directory,a.seconds,mode) for c in json.loads(Path(a.input).read_text(encoding='utf8'))]))
