"""Tighter exact target-only formulation: at other meals one ingredient suffices."""
import argparse
import bisect
import json
import math
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
from ortools.sat.python import cp_model
from oracle_balance import oracle
from meal_bound import pool_value


def run(args):
    c,dest,seconds,workers=args
    path=Path(dest)/f"{c['id']:02}-target.json"
    old=json.loads(path.read_text(encoding='utf8')) if path.exists() else {}
    if old.get('status')=='OPTIMAL':
        return
    m=cp_model.CpModel()
    budgets=oracle.stock_limits(c)
    pot=[s['capacity'] for s in c['slots']]
    target=next(r for r in c['recipes'] if r['id']==c['target'])
    main=target['main'];qty=sum(main.values());lv=target['initialLevel']
    keys=[k for k,v in budgets[-1].items() if v]; en={k:c['ingredients'][k]['energy'] for k in keys}
    raw=sum(en[k]*v for k,v in main.items())
    rival=[v['main'] for v in c['recipes'] if any(main.get(k,0)<q for k,q in v['main'].items())]
    mixed=next(r['id'] for r in c['recipes'] if not r['main'])
    drops={k:[] for k in keys}; variables=[]; cumulative=0;num=0
    for t,(cap,stock) in enumerate(zip(pot,budgets)):
        serve=m.new_bool_var(f'serve{t}')
        active=m.new_bool_var('')
        m.add(serve<=active)
        m.add(sum(x for items in drops.values() for x in items)>=sum(stock.values())).only_enforce_if(~active)
        used={};other={}
        for k in keys:
            upper=min(stock.get(k,0),cap-qty+main.get(k,0))
            if any(len(v)==1 and k in v for v in rival):
                upper=min(upper,min(v[k]-1 for v in rival if len(v)==1 and k in v))
            u=m.new_int_var(0,max(0,upper),'')
            m.add(u<=max(0,upper)*serve)
            m.add(u>=main.get(k,0)*serve)
            f=m.new_bool_var('')
            used[k]=u;other[k]=f
            drops[k].extend([u,f])
            m.add(sum(drops[k])<=stock.get(k,0))
        m.add(sum(used.values())<=cap*serve)
        m.add(sum(other.values())==active-serve)
        for mix in rival:
            if len(mix)<2 or any(k not in used or stock.get(k,0)<v for k,v in mix.items()):
                continue
            blockers=[]
            for k,v in mix.items():
                b=m.new_bool_var('')
                m.add(used[k]<v).only_enforce_if(b)
                blockers.append(b)
            m.add_bool_or(blockers+[~serve])
        count=oracle.feasible_count(target,stock,pot[:t+1])
        if count==0:
            m.add(serve==0)
        premiums=[]
        xu=0; run_level=lv
        past=budgets[t-1] if t else {}
        before=oracle.feasible_count(target,past,pot[:t]) if t else 0
        for j in range(1,before+1):
            xu+=target['mainEnergy'][run_level]-raw
            free={k:max(0,past.get(k,0)-j*main.get(k,0)) for k in keys}
            room=sum(sorted((n for n in pot[:t] if n>=qty),reverse=True)[:j])-qty*j
            stock_caps={k:j*(v[k]-1-main.get(k,0)) for v in rival if len(v)==1 for k in v}
            gain=j*raw+pool_value(free,en,room,stock_caps)+xu
            if c['levelMode']=='dynamic':
                run_level=bisect.bisect_right(c['xp'],c['xp'][lv]+gain,lo=1)-1
        previous=serve
        for level in range(lv+1,run_level+1):
            up=m.new_bool_var('')
            m.add(up<=previous)
            m.add(cumulative>=(c['xp'][level]-c['xp'][lv])*up)
            premiums.append((target['mainEnergy'][level]-target['mainEnergy'][level-1])*up)
            previous=up
        increment=sum(en[k]*v for k,v in used.items())+(target['mainEnergy'][lv]-raw)*serve+sum(premiums)
        total=m.new_int_var(0,10**7,'')
        m.add(total==cumulative+increment)
        cumulative=total;num+=serve
        m.add(num<=count)
        variables.append((serve,used,other))
    _,_,ceiling=oracle.global_bounds(c,budgets,[target],math.lcm(*range(1,len(pot)+target['history']+1)))
    ceiling=min(ceiling,mathematical_energy_bound(dest,c['id']))
    m.add(cumulative<=ceiling)
    if old.get('value'):
        m.add(cumulative>=int(old['value']))
    m.maximize(cumulative)
    if old.get('trace'):
        for meal,(flag,used,other) in zip(old['trace'],variables):
            focused=meal and meal[0]==target['id']
            m.add_hint(flag,int(bool(focused)))
            light=min((meal[2] if meal else {}),key=lambda k:en[k],default=None)
            for k in keys:
                m.add_hint(used[k],meal[2].get(k,0) if focused else 0)
                m.add_hint(other[k],int(bool(not focused and k==light)))
    solver=cp_model.CpSolver()
    solver.parameters.num_search_workers=workers
    solver.parameters.max_time_in_seconds=seconds
    status=solver.solve(m)
    if status not in (cp_model.OPTIMAL,cp_model.FEASIBLE):
        assert status==cp_model.UNKNOWN,solver.status_name(status)
        return
    trace=[];experience=c['xp'][lv]
    for serve,used,other in variables:
        focus=solver.value(serve)
        use={k:solver.value(v) for k,v in (used if focus else other).items() if solver.value(v)}
        if not use:
            trace.append(None);continue
        level=bisect.bisect_right(c['xp'],experience,lo=1)-1
        strength=sum(en[k]*v for k,v in use.items())+(target['mainEnergy'][level]-raw if focus else 0)
        trace.append([target['id'] if focus else mixed,strength,use])
        if focus and c['levelMode']=='dynamic':
            experience+=strength
    e,p,t=oracle.audit(c,trace)
    bound=min(math.ceil(solver.best_objective_bound),ceiling,old.get('bound') or ceiling)
    assert t<=bound
    new=dict(status='OPTIMAL' if t==bound else 'FEASIBLE',trace=trace,value=str(t),energy=e,practice=str(p),target=t,
             bound=bound,seconds=round(solver.wall_time,2),floor=0,norms=None)
    if int(old.get('value',0))>t:
        new=old|{'bound':bound}
    oracle.save(path,new)
    print('target',c['id'],new['value'],bound,flush=True)


def mathematical_energy_bound(dest,index):
    path=Path(dest)/f'{index:02}-energy.json'
    if not path.exists():
        return 10**8
    return math.ceil(json.loads(path.read_text(encoding='utf8')).get('bound') or 10**8)


if __name__=='__main__':
    p=argparse.ArgumentParser()
    p.add_argument('input');p.add_argument('directory')
    p.add_argument('--seconds',type=int,default=30);p.add_argument('--jobs',type=int,default=3)
    p.add_argument('--workers',type=int,default=3)
    a=p.parse_args()
    oracle.check_inputs(a.input,a.directory)
    cs=json.loads(Path(a.input).read_text(encoding='utf8'))
    with ProcessPoolExecutor(a.jobs) as pool:
        list(pool.map(run,[(c,a.directory,a.seconds,a.workers) for c in cs]))
