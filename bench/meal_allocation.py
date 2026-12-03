"""Dish-specific integer ingredient allocations for tighter LP propagation."""
import bisect
import math
from fractions import Fraction
from ortools.sat.python import cp_model
from meal_bound import global_bounds, pool_value


class Allocation:
    def __init__(self,case,mode,floor,norms,incumbent,stock_limits,feasible_count):
        self.case=case;self.mode=mode;self.model=m=cp_model.CpModel()
        self.rows=[]
        budget=stock_limits(case)
        caps=[s['capacity'] for s in case['slots']]
        en={k:case['ingredients'][k]['energy'] for k,q in budget[-1].items() if q>0}
        recipes=[r for r in case['recipes'] if feasible_count(r,budget[-1],caps)]
        self.rs={r['id']:r for r in recipes}
        self.scale=math.lcm(*(j+r['history'] for r in recipes if r['main']
                     for j in range(1,1+feasible_count(r,budget[-1],caps))))
        eu,pu,tu=global_bounds(case,budget,recipes,self.scale,floor)
        relaxed=mode in ('practiceUpper','weightedUpper')
        need_p=mode in ('balanced','practice95') or relaxed
        need_t=mode in ('balanced','target95','weightedUpper')
        ranked=need_p and not relaxed
        appearances={r['id']:[] for r in recipes if r['main']}
        step_levels={}
        earned={r['id']:0 for r in recipes}
        count={r['id']:0 for r in recipes}
        spent={k:0 for k in en}
        practices=[]
        target_food_by_slot=[]
        margins={}
        self.energy_caps={}
        for r in recipes:
            main=r['main'];rid=r['id'];qty=sum(main.values())
            raw=sum(en[k]*q for k,q in main.items())
            rivals=[v['main'] for v in recipes if any(main.get(k,0)<q for k,q in v['main'].items())]
            singles={k:min(v[k]-1 for v in rivals if len(v)==1 and k in v)
                     for k in en if any(len(v)==1 and k in v for v in rivals)}
            r['_oracle']=(raw,rivals,singles)
            highs=[0]
            for t,b in enumerate(budget):
                n=feasible_count(r,b,caps[:t+1]);premium=0;max_xp=0;level=r['initialLevel']
                for j in range(1,n+1):
                    if t==len(budget)-1:
                        margins.setdefault(rid,[]).append(r['mainEnergy'][level]-raw)
                        step_levels.setdefault(rid,[]).append(level)
                    premium+=r['mainEnergy'][level]-raw
                    capsum=sum(sorted((c for c in caps[:t+1] if c>=qty),reverse=True)[:j])
                    free={k:max(0,b.get(k,0)-j*main.get(k,0)) for k in en}
                    gain=j*raw+premium+pool_value(free,en,capsum-qty*j,{k:j*(v-main.get(k,0)) for k,v in singles.items()})
                    max_xp=max(max_xp,gain)
                    if case['levelMode']=='dynamic':
                        level=bisect.bisect_right(case['xp'],case['xp'][r['initialLevel']]+gain,lo=1)-1
                highs.append(max_xp)
            self.energy_caps[rid]=highs
        for t,(stock,cap) in enumerate(zip(budget,caps)):
            active=m.new_bool_var('')
            m.add(sum(spent.values())>=sum(stock.values())).only_enforce_if(~active)
            ds={};uses={k:[] for k in en}
            for r in recipes:
                main=r['main'];rid=r['id'];qty=sum(main.values());initial=r['initialLevel']
                if qty>cap or any(stock.get(k,0)<q for k,q in main.items()):
                    continue
                raw,rivals,singles=r['_oracle']
                choose=m.new_bool_var(f'{t}_{rid}')
                maxima={k:min(cap-qty+main.get(k,0),stock.get(k,0),singles.get(k,cap)) for k in en}
                alloc={}
                for k,upper in maxima.items():
                    if not upper:
                        continue
                    v=m.new_int_var(0,upper,'')
                    m.add(v<=upper*choose)
                    if k in main:
                        m.add(v>=main[k]*choose)
                    alloc[k]=v;uses[k].append(v)
                total=sum(alloc.values())
                m.add(total<=cap*choose)
                if not main:
                    m.add(total>=choose)
                for rival in rivals:
                    if len(rival)==1 or any(maxima.get(k,0)<q for k,q in rival.items()):
                        continue
                    if sum(max(q,rival.get(k,0)) for k,q in main.items())+sum(q for k,q in rival.items() if k not in main)>cap:
                        continue
                    blockers=[]
                    for k,q in rival.items():
                        if main.get(k,0)>=q:
                            continue
                        b=m.new_bool_var('')
                        m.add(alloc[k]<=q-1).only_enforce_if(b)
                        blockers.append(b)
                    m.add_bool_or(blockers+[~choose])
                food=sum(en[k]*v for k,v in alloc.items())
                # The ranked model retains this expression for the individual
                # meal. OR-Tools mutates a SumArray on +=, so collect first.
                if rid==case['target']:target_food_by_slot.append(food)
                if ranked and main:
                    appearances[rid].append((t,choose,food))
                    count[rid]+=choose
                    m.add(count[rid]<=feasible_count(r,stock,caps[:t+1]))
                    ds[rid]=(choose,alloc)
                    continue
                bonus=(r['mainEnergy'][initial]-raw)*choose
                if main and case['levelMode']=='dynamic':
                    base_xp=case['xp'][initial];prev=choose
                    reachable=bisect.bisect_right(case['xp'],base_xp+self.energy_caps[rid][t],lo=1)-1
                    for level in range(initial+1,reachable+1):
                        u=m.new_bool_var('')
                        threshold=case['xp'][level]-base_xp
                        m.add(u<=prev)
                        m.add(earned[rid]>=threshold*u)
                        bonus+=(r['mainEnergy'][level]-r['mainEnergy'][level-1])*u
                        prev=u
                count[rid]+=choose
                possible=feasible_count(r,stock,caps[:t+1])
                m.add(count[rid]<=possible)
                new=m.new_int_var(0,self.energy_caps[rid][t+1],'')
                m.add(new==earned[rid]+food+bonus)
                earned[rid]=new
                ds[rid]=(choose,alloc)
            m.add(sum(choose for choose,_ in ds.values())==active)
            for k,row in uses.items():
                spent[k]=spent[k]+sum(row)
                m.add(spent[k]<=stock.get(k,0))
            self.rows.append(ds)
        if ranked:
            # A recipe's jth cook has a known practice denominator. Allocate its raw
            # food energy to that occurrence and follow the XP once per cook.
            for rid,rows in appearances.items():
                r=self.rs[rid];raw=r['_oracle'][0];initial=r['initialLevel']
                by_slot={t:[] for t,_,_ in rows};prior_time=0;prior_done=1
                for j,reachable in enumerate(step_levels[rid],1):
                    done=m.new_bool_var('')
                    times=[];which=[]
                    food_at_rank=m.new_int_var(0,max(caps)*max(en.values()),'')
                    for t,choose,food in rows:
                        if feasible_count(r,budget[t],caps[:t+1])<j:continue
                        flag=m.new_bool_var('')
                        which.append(flag);by_slot[t].append(flag)
                        m.add(food_at_rank==food).only_enforce_if(flag)
                        times.append((t+1)*flag)
                    m.add(sum(which)==done);m.add(done<=prior_done)
                    m.add(food_at_rank==0).only_enforce_if(~done)
                    when=sum(times);m.add(when>prior_time).only_enforce_if(done)
                    prior_time=when;prior_done=done
                    gain=earned[rid];upgrades=[];previous=done
                    base=(r['mainEnergy'][initial]-raw)*done
                    for l in range(initial+1,reachable+1):
                        u=m.new_bool_var('');upgrades.append(u)
                        threshold=case['xp'][l]-case['xp'][initial]
                        m.add(u<=previous);previous=u
                        m.add(gain>=threshold*u)
                        m.add(gain<threshold).only_enforce_if([done,~u])
                        base+=(r['mainEnergy'][l]-r['mainEnergy'][l-1])*u
                    new=m.new_int_var(0,self.energy_caps[rid][-1],'')
                    m.add(new==gain+food_at_rank+base);earned[rid]=new
                    practices.append(((70-initial)*done-sum(upgrades))*(self.scale//(r['history']+j)))
                for t,choose,food in rows:m.add(sum(by_slot[t])==choose)
        premium_caps=[];practice_caps=[];target_caps=[]
        for r in recipes:
            if not r['main']:continue
            rid=r['id']
            level=r['initialLevel'];xp=case['xp'][level]
            for j,margin in enumerate(margins[rid],1):
                done=m.new_bool_var('')
                m.add(count[rid]>=j).only_enforce_if(done)
                m.add(count[rid]<j).only_enforce_if(~done)
                premium_caps.append(done*margin)
                if rid==case['target']:target_caps.append(done*margin)
                if need_p and r['initialLevel']<70:
                    practice_caps.append(done*(70-level)*(self.scale//(r['history']+j)))
                    if case['levelMode']=='dynamic':
                        xp+=r['mainEnergy'][level]
                        level=bisect.bisect_right(case['xp'],xp,lo=1)-1
        energy=sum(earned.values())
        target=earned[case['target']]
        m.add(energy<=sum(en[k]*v for k,v in spent.items())+sum(premium_caps))
        m.add(target<=sum(target_food_by_slot)+sum(target_caps))
        if relaxed:practices=practice_caps
        elif need_p:m.add(sum(practices)<=sum(practice_caps))
        m.add(energy<=eu)
        m.add(target<=tu)
        if need_p:m.add(sum(practices)<=pu)
        if floor:m.add(energy>=floor)
        self.unit=Fraction(1)
        if mode in ('balanced','weightedUpper'):
            wp=Fraction(1,self.scale*norms[0]) if norms[0] else 0
            wt=Fraction(1,norms[1]) if norms[1] else 0
            den=math.lcm(wp.denominator,wt.denominator)
            self.unit=Fraction(1,den)
            obj=int(wp*den)*sum(practices)+int(wt*den)*target
        elif need_p:
            obj=sum(practices);self.unit=Fraction(1,self.scale)
        else:
            obj=target if need_t else energy
        m.add(obj>=math.ceil(incumbent/self.unit))
        m.maximize(obj)

    def solve(self,seconds,workers,hint):
        m=self.model
        if hint is not None:
            for row,meal in zip(self.rows,hint):
                for rid,(choice,alloc) in row.items():
                    use=meal[2] if meal and meal[0]==rid else {}
                    m.add_hint(choice,int(bool(use)))
                    for k,var in alloc.items():
                        m.add_hint(var,use.get(k,0))
        s=cp_model.CpSolver();s.parameters.num_search_workers=workers
        s.parameters.max_time_in_seconds=seconds
        result=s.solve(m)
        if result==cp_model.MODEL_INVALID:raise ValueError(m.validate())
        out={'status':s.status_name(result),'seconds':round(s.wall_time,2),'bound':s.best_objective_bound*float(self.unit)}
        if result not in (cp_model.OPTIMAL,cp_model.FEASIBLE):return out
        exp={k:self.case['xp'][r['initialLevel']] for k,r in self.rs.items()}
        trace=[]
        for row in self.rows:
            entry=None
            for rid,(chosen,alloc) in row.items():
                if not s.value(chosen):continue
                r=self.rs[rid]
                lv=bisect.bisect_right(self.case['xp'],exp[rid],lo=1)-1
                use={k:s.value(v) for k,v in alloc.items() if s.value(v)}
                energy=r['mainEnergy'][lv]+sum(n*self.case['ingredients'][k]['energy'] for k,n in use.items())-r['_oracle'][0]
                if r['main'] and self.case['levelMode']=='dynamic':exp[rid]+=energy
                entry=[rid,energy,use]
            trace.append(entry)
        out['trace']=trace
        return out
