"""Small count relaxation. Every dated menu is feasible in this model."""
import bisect
import math
from fractions import Fraction
from ortools.sat.python import cp_model


def pool_value(available, energy, limit, caps=None):
    value=0
    for k in sorted(available,key=lambda k:-energy[k]):
        take=min(limit,available[k],caps.get(k,limit) if caps else limit)
        value+=take*energy[k]
        limit-=take
    return value


def global_bounds(case,limits,recipes,scale, floor=0, norms=None):
    ingredients={k:v['energy'] for k,v in case['ingredients'].items()}
    stock=limits[-1]
    capacities=[s['capacity'] for s in case['slots']]
    n=len(capacities)
    m=cp_model.CpModel()
    portions={}
    bonus_terms=[]
    practice_terms=[]
    max_target=0
    target_energy=0
    # Input is cumulative supply; catalog energy per ingredient is an integer.
    base=pool_value(stock,ingredients,sum(capacities))
    for r in recipes:
        main=r['main']
        if not main:
            continue
        needed=sum(main.values())
        count=min([sum(c>=needed for c in capacities)]+[stock.get(k,0)//q for k,q in main.items()])
        if count==0:
            continue
        raw=sum(q*ingredients[k] for k,q in main.items())
        unary=[]
        for j in range(count):
            flag=m.new_bool_var('')
            if j:
                m.add(flag<=unary[-1])
            unary.append(flag)
        portions[r['id']]=sum(unary)
        # Across k meals of this dish, filler cannot complete another one-ingredient recipe.
        per_meal={next(iter(v['main'])):next(iter(v['main'].values()))-1
                  for v in case['recipes'] if len(v['main'])==1 and
                  main.get(next(iter(v['main'])),0)<next(iter(v['main'].values()))}
        top_level=low_level=r['initialLevel']
        xp_low=case['xp'][low_level]
        bonus=0
        for j,flag in enumerate(unary,1):
            practice_terms.append(flag*(70-low_level)*(scale//(r['history']+j)))
            premium=r['mainEnergy'][top_level]-raw
            bonus+=premium
            bonus_terms.append(flag*premium)
            # Reserve all required mains before allocating filler to these portions.
            free={k:max(0,q-j*main.get(k,0)) for k,q in stock.items()}
            cap_max=sum(sorted((c for c in capacities if c>=needed),reverse=True)[:j])
            food=pool_value(free,ingredients,cap_max-j*needed,
                            {k:j*(v-main.get(k,0)) for k,v in per_meal.items()})
            xp_upper=j*raw+food+bonus
            if r['id']==case['target']:
                max_target=max(max_target,xp_upper)
            if case['levelMode']=='dynamic':
                top_level=bisect.bisect_right(case['xp'],case['xp'][r['initialLevel']]+xp_upper,lo=1)-1
                xp_low+=r['mainEnergy'][low_level]
                low_level=bisect.bisect_right(case['xp'],xp_low,lo=1)-1
        if r['id']==case['target']:
            # Cap target filler by the best k eligible pots, by forbidden single
            # ingredient recipes, and by the stock left after other dishes' mains.
            target_used={k:m.new_int_var(0,q,'') for k,q in stock.items()}
            for k,v in target_used.items():
                m.add(v>=portions[r['id']]*main.get(k,0))
                if k in per_meal:
                    m.add(v<=per_meal[k]*portions[r['id']])
            largest=sorted((c for c in capacities if c>=needed),reverse=True)
            m.add(sum(target_used.values())<=sum(unary[j]*largest[j] for j in range(count)))
            target_premiums=bonus_terms[-count:]
            target_energy=sum(ingredients[k]*v for k,v in target_used.items())+sum(target_premiums)
            m.add(target_energy<=max_target)
    for k,q in stock.items():
        m.add(sum(r['main'].get(k,0)*portions.get(r['id'],0) for r in recipes)<=q)
        if isinstance(target_energy,int) is False:
            m.add(target_used[k]+sum(r['main'].get(k,0)*portions.get(r['id'],0)
                  for r in recipes if r['id']!=case['target'])<=q)
    for cap in sorted(set(capacities)):
        m.add(sum(portions.get(r['id'],0) for r in recipes if sum(r['main'].values())>=cap)<=sum(c>=cap for c in capacities))
    m.add(sum(portions.values())<=n)
    # Aggregate allocations by pot size. A surplus of a single ingredient cannot
    # all be used as filler if that would turn the pot into another named dish.
    # This tightens practice/energy tradeoffs without assuming a particular menu.
    grouped={};raw_by_key={k:[] for k in stock};mixed=next(r for r in case['recipes'] if not r['main'])
    named=[r for r in recipes if r['main'] and r['id'] in portions]
    for cap in set(capacities):
        counts=[]
        for r in [mixed,*named]:
            main=r['main'];qty=sum(main.values())
            if qty>cap:continue
            occ=m.new_int_var(0,capacities.count(cap),'')
            grouped.setdefault(r['id'],[]).append(occ);counts.append(occ)
            alloc=[]
            for k,q in stock.items():
                if q<=0:continue
                lim=min([cap-qty+main.get(k,0)]+[v['main'][k]-1 for v in case['recipes']
                    if len(v['main'])==1 and k in v['main'] and v['main'][k]>main.get(k,0)])
                use=m.new_int_var(0,q,'')
                m.add(use<=lim*occ)
                if k in main:m.add(use>=main[k]*occ)
                alloc.append(use);raw_by_key[k].append(use)
            m.add(sum(alloc)<=cap*occ)
        m.add(sum(counts)<=capacities.count(cap))
    for r in named:m.add(sum(grouped[r['id']])==portions[r['id']])
    for k,v in raw_by_key.items():m.add(sum(v)<=stock[k])
    raw_value=sum(ingredients[k]*sum(v) for k,v in raw_by_key.items())
    relaxed_energy=raw_value+sum(bonus_terms)
    if floor:m.add(relaxed_energy>=floor)
    solver=cp_model.CpSolver()
    solver.parameters.num_search_workers=1
    solver.parameters.max_time_in_seconds=4
    def upper(expr,fallback):
        m.maximize(expr)
        status=solver.solve(m)
        if status==cp_model.UNKNOWN:return fallback
        assert status in (cp_model.FEASIBLE,cp_model.OPTIMAL),solver.status_name(status)
        return solver.value(expr) if status==cp_model.OPTIMAL else math.ceil(solver.best_objective_bound)
    if norms:
        a=F_one(scale*norms[0]);b=F_one(norms[1])
        den=math.lcm(a.denominator,b.denominator)
        fallback=int(a*den)*scale*70*n+int(b*den)*max_target
        return Fraction(upper(int(a*den)*sum(practice_terms)+int(b*den)*target_energy,fallback),den)
    fallback=base+n*max(r['mainEnergy'][70] for r in recipes)
    return upper(relaxed_energy,fallback),upper(sum(practice_terms),scale*70*n),upper(target_energy,max_target)


def F_one(value):
    return Fraction(1)/value if value else Fraction(0)
