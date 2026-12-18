import {grade,profileAtLevel,missingFor} from './math.js';
import {evolutionTargets,evolveProfile} from './evolution.js';
import {evolutionRoute} from './evolution-advice.js';
import {evaluateTeam} from './team.js';

// Compare the same individual at one level. Inventory and time of day affect
// whether the player can evolve now, not whether a route has long-term potential.
function candidates(catalog,p,level){
  return evolutionTargets(catalog,p).filter(s=>{
    const path=evolutionRoute(catalog,p,s.id);
    return path?.length&&path.every(step=>(!step.gender||step.gender===p.gender)&&(!step.level||step.level<=level));
  });
}

export function lineGrade(catalog,p,level=30,threshold=80){
  const current=grade(catalog,p,level,threshold);
  let best={...current,speciesId:p.speciesId};
  if(current.score==null)return best;
  for(const species of candidates(catalog,p,level)){
    const projected=evolveProfile(catalog,p,species.id);
    const result=grade(catalog,projected,level,threshold);
    if(result.score!=null&&result.score>best.score+1e-8)best={...result,speciesId:species.id};
  }
  return best;
}

// Compare all terminal branches, even if an intermediate evolution is shared.
// The trainee occupies one slot. A full team tries each possible substitution.
export function preferredBranch(catalog,p,context){
  if(!p.level||!p.nature||evolutionTargets(catalog,p).length<2)return null;
  const forms=candidates(catalog,p,Infinity);
  const parents=new Set(forms.flatMap(s=>evolutionRoute(catalog,p,s.id).map(step=>step.from)));
  const ends=forms.filter(s=>!parents.has(s.id));
  if(ends.length<2)return null;
  const minLevel=Math.max(p.level,...ends.flatMap(s=>evolutionRoute(catalog,p,s.id).map(step=>step.level||1)));
  const level=minLevel<30&&grade(catalog,p,30).available?30:minLevel;
  // Missing future food slots must not turn every branch into a tie.
  const energyLevel=missingFor(catalog,p,level,true).length?minLevel:level;
  const members=context.peers.map(x=>x.profile).filter(x=>x.id!==p.id&&context.currentTeam.includes(x.id));
  const groups=members.length===5?members.map(m=>members.filter(x=>x!==m)):[members];
  const ranked=[];
  for(const species of ends){
    const projected=evolveProfile(catalog,profileAtLevel(catalog,p,energyLevel),species.id);
    const score=grade(catalog,projected,level).score;
    if(score==null)continue;
    const energies=groups.map(group=>evaluateTeam(catalog,[...group,projected],context.settings,context.dishType).score)
      .filter(Number.isFinite);
    ranked.push({species,score,level,energyLevel,energy:energies.length?Math.max(...energies):null});
  }
  ranked.sort((a,b)=>Math.round(b.score*10)-Math.round(a.score*10)||(b.energy??0)-(a.energy??0));
  if(!ranked.length)return null;
  const best=ranked[0];
  const tied=ranked.filter(x=>Math.round(x.score*10)===Math.round(best.score*10)&&
    Math.round(x.energy||0)===Math.round(best.energy||0));
  return {...best,tied:tied.map(x=>x.species),teamSize:groups[0].length+1};
}
