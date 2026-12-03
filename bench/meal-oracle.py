"""Exact integer model for the dated stock, meal, filler and recipe objectives.

python bench/meal-oracle.py replay.json results_dir [--seconds 60] [--jobs 3]
Requires ortools. Results carry both a replayable witness and an upper bound.
"""
import argparse
import bisect
import hashlib
import json
import math
from concurrent.futures import ProcessPoolExecutor
from fractions import Fraction
from pathlib import Path

from ortools.sat.python import cp_model
from meal_bound import global_bounds
from meal_allocation import Allocation


def stock_limits(case):
    stock = dict(case['stock'])
    limits = []
    for slot in case['slots']:
        for key, qty in slot['arrivals'].items():
            stock[key] = stock.get(key, 0) + qty
        limits.append({k: max(0, v - case['reserved'].get(k, 0)) for k, v in stock.items()})
    return limits


def feasible_count(recipe, stock, capacities):
    return min([sum(c >= sum(recipe['main'].values()) for c in capacities)] +
               [stock.get(k, 0) // q for k, q in recipe['main'].items()])


def audit(case, trace):
    """Independent replay for both online decisions and integer-program witnesses."""
    stock = dict(case['stock'])
    recipes = {r['id']: r for r in case['recipes']}
    levels = {k: r['initialLevel'] for k, r in recipes.items()}
    xp = {k: case['xp'][l] for k, l in levels.items()}
    counts = {k: r['history'] for k, r in recipes.items()}
    energy, practice, target = 0, Fraction(0), 0
    assert len(trace) == len(case['slots'])
    for slot, meal in zip(case['slots'], trace):
        for k, q in slot['arrivals'].items():
            stock[k] = stock.get(k, 0) + q
        if not meal:
            assert all(n <= case['reserved'].get(k, 0) for k, n in stock.items())
            continue
        rid, strength, used = meal
        recipe = recipes[rid]
        main = recipe['main']
        assert all(int(n) == n and 0 <= n <= max(0, stock.get(k, 0)-case['reserved'].get(k, 0)) for k, n in used.items())
        assert 0 < sum(used.values()) <= slot['capacity']
        assert all(used.get(k, 0) >= q for k, q in main.items())
        for other in recipes.values():
            if any(main.get(k, 0) < q for k, q in other['main'].items()):
                assert any(used.get(k, 0) < q for k, q in other['main'].items())
        level = levels[rid]
        actual = recipe['mainEnergy'][level] + sum((n-main.get(k, 0))*case['ingredients'][k]['energy'] for k, n in used.items())
        assert strength == actual, (case['id'], rid, strength, actual)
        for k, n in used.items():
            stock[k] -= n
        energy += actual
        if main and level < 70:
            practice += Fraction(70-level, 1+counts[rid])
            counts[rid] += 1
            if rid == case['target']:
                target += actual
            if case['levelMode'] == 'dynamic':
                xp[rid] += actual
                levels[rid] = bisect.bisect_right(case['xp'], xp[rid], lo=1)-1
    return energy, practice, target


class Oracle:
    def __init__(self, case, mode, floor=0, norms=None, incumbent=0):
        self.case, self.mode = case, mode
        self.model = m = cp_model.CpModel()
        limits = stock_limits(case)
        caps = [s['capacity'] for s in case['slots']]
        ingredients = {k: case['ingredients'][k]['energy'] for k, n in limits[-1].items() if n}
        recipes = [r for r in case['recipes'] if feasible_count(r, limits[-1], caps)]
        if mode == 'target':
            # Replacing every other dish with a single filler saves ingredients and keeps
            # the target's level and rewards identical or improvable.
            recipes = [r for r in recipes if not r['main'] or r['id'] == case['target']]
        self.scale = math.lcm(*(j+r['history'] for r in recipes if r['main']
                               for j in range(1, 1+feasible_count(r, limits[-1], caps))))
        bound_energy,bound_practice,bound_target=global_bounds(case,limits,recipes,self.scale)
        self.trace_vars = []
        spent = {k: 0 for k in ingredients}
        gain = {r['id']: 0 for r in recipes}
        counts = {r['id']: 0 for r in recipes}
        energy_terms, practice_terms, target_terms = [], [], []
        all_recipes = [r for r in case['recipes'] if r['main'] and feasible_count(r, limits[-1], caps)]
        practice_needed = mode in ('even', 'practice95', 'balanced')
        pure_even = mode == 'even'
        upper_energy = sum(q*ingredients[k] for k,q in limits[-1].items() if k in ingredients)
        max_ingredient = max(ingredients.values())
        max_meal = max(caps)*max_ingredient + max(r['mainEnergy'][70] for r in recipes)
        use_level = case['levelMode'] == 'dynamic'
        for t, (stock, cap) in enumerate(zip(limits, caps)):
            available = {k: min(cap,stock.get(k, 0)) for k in ingredients if stock.get(k, 0)}
            y = {k:m.new_int_var(0,v,f'y{t}_{k}') for k,v in available.items()}
            chosen = {}
            qty = sum(y.values())
            active = m.new_bool_var(f'active{t}')
            m.add(qty >= active)
            m.add(qty <= cap*active)
            m.add(sum(spent.values()) >= sum(stock.values())).only_enforce_if(~active)
            for k, v in y.items():
                spent[k] = spent[k] + v
                m.add(spent[k] <= stock[k])
            # Indicator that a particular recipe can be made from the total in this pot.
            satisfies = {}
            for r in all_recipes:
                if sum(r['main'].values()) > cap or any(available.get(k,0)<q for k,q in r['main'].items()):
                    continue
                enough = []
                for k,q in r['main'].items():
                    flag = m.new_bool_var('')
                    m.add(y[k]>=q).only_enforce_if(flag)
                    m.add(y[k]<q).only_enforce_if(~flag)
                    enough.append(flag)
                satisfies[r['id']] = enough
            base_value = sum(v*ingredients[k] for k,v in y.items())
            bonuses = []
            slot_energy = m.new_int_var(0, max_meal, f'e{t}')
            for r in recipes:
                rid, main, initial = r['id'],r['main'],r['initialLevel']
                if main and rid not in satisfies:
                    continue
                choose = m.new_bool_var(f'c{t}_{rid}')
                chosen[rid] = choose
                for k,q in main.items():
                    m.add(y[k]>=q).only_enforce_if(choose)
                for other in all_recipes:
                    if other['id'] in satisfies and any(main.get(k,0)<q for k,q in other['main'].items()):
                        m.add_bool_or([~f for f in satisfies[other['id']]]+[~choose])
                if not main:
                    if pure_even or mode == 'target':
                        m.add(qty==1).only_enforce_if(choose)
                    continue
                if pure_even:
                    # Extras can only unlock a higher level sooner, reducing practice.
                    m.add(qty==sum(main.values())).only_enforce_if(choose)
                raw = sum(q*ingredients[k] for k,q in main.items())
                before = feasible_count(r, limits[t-1], caps[:t]) if t else 0
                max_level = initial
                if use_level and before and not pure_even:
                    max_gain = min(upper_energy + before * (r['mainEnergy'][70]-raw), before * max_meal)
                    max_level = bisect.bisect_right(case['xp'],case['xp'][initial]+max_gain,lo=1)-1
                    # Tighten again using reachable levels instead of the level-70 reward.
                    for _ in range(3):
                        max_gain = min(upper_energy + before*(r['mainEnergy'][max_level]-raw),
                                       before*(r['mainEnergy'][max_level]-raw+max(caps[:t])*max_ingredient))
                        max_level = bisect.bisect_right(case['xp'],case['xp'][initial]+max_gain,lo=1)-1
                if pure_even:
                    # With mains only, a recipe's nth practice reward is deterministic.
                    bonus = (r['mainEnergy'][initial]-raw)*choose
                elif initial==max_level:
                    bonus = (r['mainEnergy'][initial]-raw)*choose
                    gap = (70-initial)*choose
                else:
                    flags = []
                    for level in range(initial, max_level+1):
                        flag = m.new_bool_var('')
                        if level > initial:
                            m.add(gain[rid]>=case['xp'][level]-case['xp'][initial]).only_enforce_if(flag)
                        if level < 70:
                            m.add(gain[rid]<case['xp'][level+1]-case['xp'][initial]).only_enforce_if(flag)
                        flags.append(flag)
                    m.add(sum(flags)==choose)
                    bonus = sum((r['mainEnergy'][initial+j]-raw)*flag for j,flag in enumerate(flags))
                    gap = sum((70-initial-j)*flag for j,flag in enumerate(flags))
                bonuses.append(bonus)
                if not pure_even and (use_level or rid==case['target']):
                    deposited = m.new_int_var(0,max_meal,'')
                    m.add(deposited==slot_energy).only_enforce_if(choose)
                    m.add(deposited==0).only_enforce_if(~choose)
                    gain[rid] = gain[rid]+deposited
                    if rid==case['target'] and initial<70:
                        # Fixtures cannot reach Lv.70 on a target with these total supplies.
                        assert case['xp'][initial]+len(caps)*max_meal < case['xp'][70]
                        target_terms.append(deposited)
                if practice_needed and not pure_even and initial<70 and use_level:
                    if before:
                        ranks=[]
                        for j in range(min(before+1,feasible_count(r,stock,caps[:t+1]))):
                            ranked=m.new_bool_var('')
                            m.add(counts[rid]==j).only_enforce_if(ranked)
                            ranks.append(ranked)
                            part=m.new_int_var(0,70-initial,'')
                            m.add(part==gap).only_enforce_if(ranked)
                            m.add(part==0).only_enforce_if(~ranked)
                            practice_terms.append(part*(self.scale//(r['history']+j+1)))
                        m.add(sum(ranks)==choose)
                    else:
                        practice_terms.append(gap*(self.scale//(r['history']+1)))
                counts[rid] += choose
            m.add(sum(chosen.values())==active)
            m.add(slot_energy==base_value+sum(bonuses))
            energy_terms.append(slot_energy)
            self.trace_vars.append((y,chosen,slot_energy))
        if practice_needed and (pure_even or not use_level):
            for r in recipes:
                if not r['main'] or r['initialLevel']==70:
                    continue
                rid=r['id']
                level=r['initialLevel']
                experience=case['xp'][level]
                for j in range(1,feasible_count(r,limits[-1],caps)+1):
                    done=m.new_bool_var('')
                    m.add(counts[rid]>=j).only_enforce_if(done)
                    m.add(counts[rid]<j).only_enforce_if(~done)
                    practice_terms.append(done*(70-level)*(self.scale//(r['history']+j)))
                    if use_level:
                        experience+=r['mainEnergy'][level]
                        level=bisect.bisect_right(case['xp'],experience,lo=1)-1
        energy=sum(energy_terms)
        if mode!='target':
            m.add(energy<=bound_energy)
        if practice_needed:
            m.add(sum(practice_terms)<=bound_practice)
        if target_terms:
            m.add(sum(target_terms)<=bound_target)
        if floor:
            m.add(energy>=floor)
        if mode=='balanced':
            # Equal shares of attainable practice and target experience at the energy floor.
            p,t=norms
            a=Fraction(1,self.scale*p) if p else Fraction(0)
            b=Fraction(1,t) if t else Fraction(0)
            den=math.lcm(a.denominator,b.denominator)
            self.unit=Fraction(1,den)
            objective=int(a*den)*sum(practice_terms)+int(b*den)*sum(target_terms)
        elif practice_needed:
            objective=sum(practice_terms)
            self.unit=Fraction(1,self.scale)
        else:
            objective=sum(target_terms) if mode in ('target','target95') else energy
            self.unit=Fraction(1)
        m.add(objective>=math.ceil(Fraction(incumbent)/self.unit))
        m.maximize(objective)

    def solve(self,seconds,workers,hint=None):
        m=self.model
        if hint is not None:
            for (y, chosen, _), meal in zip(self.trace_vars,hint):
                for k,var in y.items():
                    m.add_hint(var,meal[2].get(k,0) if meal else 0)
                for rid,var in chosen.items():
                    m.add_hint(var,int(bool(meal and rid==meal[0])))
        solver=cp_model.CpSolver()
        solver.parameters.max_time_in_seconds=seconds
        solver.parameters.num_search_workers=workers
        status=solver.solve(m)
        if status==cp_model.MODEL_INVALID:
            raise ValueError(m.validate())
        out={'status':solver.status_name(status),'seconds':round(solver.wall_time,2)}
        if status in (cp_model.FEASIBLE,cp_model.OPTIMAL):
            trace=[]
            for y,chosen,e in self.trace_vars:
                rid=next((k for k,var in chosen.items() if solver.value(var)),None)
                trace.append([rid,solver.value(e),{k:solver.value(v) for k,v in y.items() if solver.value(v)}] if rid else None)
            if self.mode=='even' and self.case['levelMode']=='dynamic':
                # Its reduced model uses only the count for practice; reconstruct energy.
                exp={r['id']:self.case['xp'][r['initialLevel']] for r in self.case['recipes']}
                recipes={r['id']:r for r in self.case['recipes']}
                for meal in trace:
                    if meal and recipes[meal[0]]['main']:
                        level=bisect.bisect_right(self.case['xp'],exp[meal[0]],lo=1)-1
                        meal[1]=recipes[meal[0]]['mainEnergy'][level]
                        exp[meal[0]]+=meal[1]
            energy,practice,target=audit(self.case,trace)
            out.update(trace=trace,energy=energy,practice=str(practice),target=target)
        out['bound']=float(solver.best_objective_bound*self.unit) if status!=cp_model.INFEASIBLE else None
        return out


def build_model(case,mode,floor,norms,incumbent):
    if mode in ('energy','practice95','target95','balanced','practiceUpper','weightedUpper'):
        return Allocation(case,mode,floor,norms,incumbent,stock_limits,feasible_count)
    return Oracle(case,mode,floor,norms,incumbent)


def save(path, data):
    temp=path.with_suffix('.tmp')
    temp.write_text(json.dumps(data,ensure_ascii=False),encoding='utf-8')
    temp.replace(path)


def check_inputs(inputfile,directory):
    directory=Path(directory)
    directory.mkdir(parents=True,exist_ok=True)
    fingerprint=hashlib.sha256(Path(inputfile).read_bytes()).hexdigest()
    manifest=directory/'replay.sha256'
    if manifest.exists():
        if manifest.read_text(encoding='ascii').strip()!=fingerprint:
            raise ValueError('These results belong to a different replay. Choose a new results directory.')
    elif any(directory.glob('*.json')):
        raise ValueError('Existing results have no input fingerprint. Use an empty results directory.')
    else:
        manifest.write_text(fingerprint+'\n',encoding='ascii')
    sources=('meal-oracle.py','meal_allocation.py','meal_bound.py','oracle_target.py','oracle_mip.py','oracle_balance.py')
    model_hash=hashlib.sha256(b'\0'.join(Path(__file__).with_name(name).read_bytes() for name in sources)).hexdigest()
    model_manifest=directory/'model.sha256'
    if model_manifest.exists():
        if model_manifest.read_text(encoding='ascii').strip()!=model_hash:
            raise ValueError('The oracle model changed. Run the benchmark in a fresh results directory.')
    elif any(directory.glob('*.json')):
        raise ValueError('Cached results predate the model fingerprint. Use a fresh results directory.')
    else:
        model_manifest.write_text(model_hash+'\n',encoding='ascii')


def run_job(job):
    c,mode,dest,seconds,workers=job
    path=Path(dest)/f"{c['id']:02}-{mode}.json"
    if path.exists() and json.loads(path.read_text(encoding='utf-8'))['status']=='OPTIMAL':
        return
    related={}
    for f in Path(dest).glob(f"{c['id']:02}-*.json"):
        related[f.stem.split('-')[1]]=json.loads(f.read_text(encoding='utf-8'))
    floor=0
    norms=None
    if mode in ('balanced','practice95','target95'):
        if related.get('energy',{}).get('status')!='OPTIMAL':
            return
        floor=(95*related['energy']['energy']+99)//100
    if mode=='balanced':
        if any(related.get(x,{}).get('status')!='OPTIMAL' for x in ('practice95','target95')):
            return
        norms=(Fraction(related['practice95']['practice']),related['target95']['target'])
    candidates=[v['trace'] for v in c['online'].values()]
    candidates+= [v['trace'] for v in related.values() if 'trace' in v]
    key=(lambda a:a[0]) if mode=='energy' else (lambda a:a[1]) if mode in ('even','practice95') else (lambda a:a[2])
    if mode=='balanced':
        key=lambda a:(a[1]/norms[0] if norms[0] else 0)+(Fraction(a[2],norms[1]) if norms[1] else 0)
    valid=[(key(a),trace) for trace in candidates if (a:=audit(c,trace))[0]>=floor]
    hint=max(valid,key=lambda v:v[0])[1] if valid else None
    model=build_model(c,mode,floor,norms,max((v[0] for v in valid),default=0))
    res=model.solve(seconds,workers,hint)
    if res.get('trace') is not None:
        e,p,t=audit(c,res['trace'])
        res.update(energy=e,practice=str(p),target=t)
        value=key((e,p,t))
        res['value']=str(value)
        if res['status']=='OPTIMAL':
            assert abs(res['bound']-float(value))<1e-5,(mode,c['id'],res['bound'],value)
    if valid:
        val,tr=max(valid,key=lambda v:v[0])
        if val>Fraction(res.get('value',-1)):
            assert res['status'] not in ('OPTIMAL','INFEASIBLE'),(c['id'],mode)
            e,p,t=audit(c,tr)
            res.update(value=str(val),trace=tr,energy=e,practice=str(p),target=t)
    if res.get('value') and res['bound'] is not None and res['bound']+1e-5<float(Fraction(res['value'])):
        # UNKNOWN before a bound is installed reports zero, which is not an upper bound.
        assert res['status']=='UNKNOWN'
        res['bound']=None
    if path.exists():
        prev=json.loads(path.read_text(encoding='utf-8'))
        if prev.get('bound') is not None and res['bound'] is not None:
            res['bound']=min(prev['bound'],res['bound'])
    res.update(floor=floor,norms=[str(v) for v in norms] if norms else None)
    save(path,res)
    print(c['id'],mode,res['status'],res.get('value'),res['bound'],flush=True)


if __name__=='__main__':
    p=argparse.ArgumentParser()
    p.add_argument('input'); p.add_argument('dest')
    p.add_argument('--seconds',type=float,default=60)
    p.add_argument('--jobs',type=int,default=3); p.add_argument('--workers',type=int,default=3)
    p.add_argument('--modes',default='energy,even,target,practice95,target95,balanced')
    p.add_argument('--cases',default='1,2,3,4,5,6,7,8,9,10')
    args=p.parse_args()
    cs=json.loads(Path(args.input).read_text(encoding='utf-8'))
    check_inputs(args.input,args.dest)
    ids={int(v) for v in args.cases.split(',')}
    with ProcessPoolExecutor(max_workers=args.jobs) as pool:
        for mode in args.modes.split(','):
            list(pool.map(run_job,[(c,mode,args.dest,args.seconds,args.workers) for c in cs if c['id'] in ids]))
