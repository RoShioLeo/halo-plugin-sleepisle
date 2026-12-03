"""Bound the same 95%-energy objective even when its energy optimum is pending."""
import argparse
import importlib.util
import json
import math
from concurrent.futures import ProcessPoolExecutor
from fractions import Fraction as F
from pathlib import Path

spec=importlib.util.spec_from_file_location('oracle',Path(__file__).with_name('meal-oracle.py'))
oracle=importlib.util.module_from_spec(spec)
spec.loader.exec_module(oracle)


def record(c,dest,seconds,workers,refine):
    paths=Path(dest)
    entries={p.stem.split('-')[1]:json.loads(p.read_text(encoding='utf8'))
             for p in paths.glob(f"{c['id']:02}-*.json") if p.stem.split('-')[1]!='intervals'}
    scores=[(oracle.audit(c,v['trace']),v['trace']) for v in [*c['online'].values(),*entries.values()] if 'trace' in v]
    budgets=oracle.stock_limits(c)
    caps=[s['capacity'] for s in c['slots']]
    rs=[r for r in c['recipes'] if oracle.feasible_count(r,budgets[-1],caps)]
    scale=math.lcm(*(r['history']+j for r in rs if r['main'] for j in range(1,1+oracle.feasible_count(r,budgets[-1],caps))))
    eu,pu,tu=oracle.global_bounds(c,budgets,rs,scale)
    def limits(i,mode,upper):
        a,tr=max(scores,key=lambda s:s[0][i])
        entry=entries.get(mode,{})
        if entry.get('status')=='OPTIMAL':
            upper=a[i]
        elif entry.get('bound') is not None:
            # Floating-point CP bounds are safely rounded to the next grid value.
            grid=scale if i==1 else 1
            upper=min(upper,F(math.ceil(entry['bound']*grid-1e-6),grid))
        assert a[i]<=upper,(c['id'],mode,a[i],upper)
        return (F(a[i]),F(upper),tr)
    e=limits(0,'energy',eu)
    p=limits(1,'even',F(pu,scale))
    t=limits(2,'target',min(tu,e[1]))
    lo=math.ceil(e[0]*F(95,100)); hi=math.ceil(e[1]*F(95,100))
    # Actual E* always puts its energy floor in [lo, hi]. Dated witnesses with
    # E>=hi are unconditionally feasible. Solves at lo give safe upper bounds.
    def maximise(mode, floor, objective, outside, norms=None):
        strict=[(objective(a),tr) for a,tr in scores if a[0]>=hi]
        if strict:
            v,tr=max(strict,key=lambda pair:pair[0])
            if v==outside:return F(v),F(v),tr
        if mode in entries and entries[mode].get('status')=='OPTIMAL' and entries[mode].get('floor')==floor and (norms is None or entries[mode].get('norms')==[str(x) for x in norms]):
            data=entries[mode]
        else:
            possible=[(objective(a),tr) for a,tr in scores if a[0]>=floor]
            val,hint=max(possible,key=lambda pair:pair[0]) if possible else (0,None)
            model=oracle.build_model(c,mode,floor,norms,val)
            data=model.solve(seconds,workers,hint)
            if data['status']=='INFEASIBLE' and possible:
                raise AssertionError((c['id'],mode,'rejected feasible witness'))
        if 'trace' in data:
            metrics=oracle.audit(c,data['trace'])
            assert metrics[0]>=floor
            scores.append((metrics,data['trace']))
        strict=[(objective(a),tr) for a,tr in scores if a[0]>=hi]
        if not strict:
            return F(0),outside,None
        low,tr=max(strict,key=lambda v:v[0])
        up=outside
        if data['status']=='OPTIMAL':
            up=min(up,objective(oracle.audit(c,data['trace'])))
        elif data.get('bound') and mode in ('target95','practice95'):
            grid=1 if mode=='target95' else scale
            up=min(up,F(math.ceil(data['bound']*grid-1e-6),grid))
        if mode=='balanced' and data['status']=='FEASIBLE':
            # Bound reported in normalized units. Keep the rounding conservative.
            up=min(up,F(str(data['bound']+1e-8)))
        assert low<=up,(c['id'],mode,low,up)
        return F(low),F(up),tr
    _,pc,tc=oracle.global_bounds(c,budgets,rs,scale,lo)
    def tighter(mode,norms,metric,upper):
        if not refine:return upper
        possible=[(metric(a),tr) for a,tr in scores if a[0]>=lo]
        lower,hint=max(possible,key=lambda v:v[0])
        if lower>=upper:return upper
        model=oracle.build_model(c,mode,lo,norms,lower)
        r=model.solve(refine,workers,hint)
        if r.get('trace'):
            metrics=oracle.audit(c,r['trace']);assert metrics[0]>=lo
            scores.append((metrics,r['trace']))
        if r.get('bound',0)>0:
            # Outward rounding on the integer objective lattice.
            raw=r['bound']/float(model.unit)
            bound=F(math.floor(raw+max(1e-5,8*math.ulp(raw))))*model.unit
            return min(upper,bound)
        return upper
    pbound=min(p[1],F(pc,scale))
    if entries.get('practice95',{}).get('status')!='OPTIMAL':
        pbound=tighter('practiceUpper',None,lambda a:a[1],pbound)
    pn=maximise('practice95',lo,lambda a:a[1],pbound)
    tn=maximise('target95',lo,lambda a:a[2],min(t[1],tc))
    # Correct trivial/certified cases before trying the weighted solve.
    if pn[0]>0 and tn[0]>0:
        optimistic=lambda a:a[1]/pn[0]+F(a[2],tn[0])
        conservative=lambda a:a[1]/pn[1]+F(a[2],tn[1])
        upper=oracle.global_bounds(c,budgets,rs,scale,lo,(pn[0],tn[0]))
        g=maximise('balanced',lo,optimistic,upper,(pn[0],tn[0]))
        valid=[(conservative(a),tr) for a,tr in scores if a[0]>=hi]
        gl,gt=max(valid,key=lambda v:v[0])
        gu=min(2,g[1])
        b=(gl,gu,gt)
    else:
        b=(F(0),F(2),None)
    # A better energy witness discovered in secondary optimization is also valid.
    e=limits(0,'energy',e[1]);p=limits(1,'even',p[1]);t=limits(2,'target',t[1])
    def encode(v):
        return dict(low=str(v[0]),high=str(v[1]),trace=v[2])
    out={k:encode(v) for k,v in [('energy',e),('even',p),('target',t),('balanced',b),('practiceNorm',pn),('targetNorm',tn)]}
    out['floor']=[math.ceil(e[0]*F(95,100)),math.ceil(e[1]*F(95,100))]
    actual=oracle.audit(c,c['online']['balanced']['trace'])
    # For any fixed menu the ratio of the two weighted scores is monotone in
    # the ratio of weights. Checking both endpoints preserves the correlation
    # between numerator and denominator even when normalization is unresolved.
    weights=[pn[0]/tn[1] if tn[1] else None,pn[1]/tn[0] if tn[0] else None]
    endpoints=[]
    for w in weights:
        co=(0,F(1)) if w is None else (F(1),w)
        base=co[0]*actual[1]+co[1]*actual[2]
        if not base:
            break
        metric=lambda a:co[0]*a[1]+co[1]*a[2]
        cu=oracle.global_bounds(c,budgets,rs,scale,lo,(1/co[0] if co[0] else 0,1/co[1] if co[1] else 0))
        if b[0]!=b[1] and actual[0]>=hi:
            cu=tighter('weightedUpper',(1/co[0] if co[0] else 0,1/co[1] if co[1] else 0),metric,cu)
        # Every qualifying menu is bounded separately on practice and target.
        cu=min(cu,co[0]*pn[1]+co[1]*tn[1])
        endpoints.append((cu/base,co,base))
    if len(endpoints)==2:
        high=max(q[0] for q in endpoints)
        low=max((min((co[0]*a[1]+co[1]*a[2])/base for _,co,base in endpoints)
                 for a,tr in scores if a[0]>=hi),default=F(0))
        if high and low:
            out['relative']=[str(1/high),str(1/low)]
            out['rawRelative']=True
    destination=paths/f"{c['id']:02}-intervals.json"
    if destination.exists():
        prior=json.loads(destination.read_text(encoding='utf8'))
        for label in ('energy','even','target','balanced','practiceNorm','targetNorm'):
            item,old=out[label],prior[label]
            if F(old['low'])>F(item['low']):
                item.update(low=old['low'],trace=old['trace'])
            item['high']=str(min(F(old['high']),F(item['high'])))
            assert F(item['low'])<=F(item['high'])
        if 'relative' in out and 'relative' in prior:
            a,b=map(F,prior['relative'])
            out['relative'][0]=str(max(F(out['relative'][0]),a))
            if b!=1 or prior.get('rawRelative') or actual[0]>=hi:
                out['relative'][1]=str(min(F(out['relative'][1]),b))
    oracle.save(destination,out)
    print('intervals',c['id'],[(k,round(float(v[0]),2),round(float(v[1]),2)) for k,v in [('E',e),('P',p),('T',t),('G',b)]],flush=True)


def job(args):
    record(*args)


if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('input');parser.add_argument('dest')
    parser.add_argument('--cases',default='1,2,3,4,5,6,7,8,9,10')
    parser.add_argument('--seconds',type=int,default=30)
    parser.add_argument('--refine',type=int,default=0)
    parser.add_argument('--jobs',type=int,default=3);parser.add_argument('--workers',type=int,default=3)
    args=parser.parse_args()
    oracle.check_inputs(args.input,args.dest)
    cases=json.loads(Path(args.input).read_text(encoding='utf8'))
    ids={int(i) for i in args.cases.split(',')}
    with ProcessPoolExecutor(args.jobs) as pool:
        list(pool.map(job,[(c,args.dest,args.seconds,args.workers,args.refine) for c in cases if c['id'] in ids]))
