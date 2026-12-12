import {EVOLUTION_TARGETS,TOXEL_NATURE_FORMS} from './evolution-data.js';
import {MAIN_SKILL_DETAILS} from './skill-details-data.js';
import {actualFrequency,carryCapacity,production} from './math.js';

export function evolutionTargets(catalog,p){
  return (EVOLUTION_TARGETS[p.speciesId]||[]).map(id=>catalog.pokemon.get(id)).filter(s=>s?.available)
    .filter(s=>p.speciesId!=='848'||!p.nature||TOXEL_NATURE_FORMS[p.nature]===s.id);
}

// Editing an already evolved individual is different from previewing a future
// evolution. Keep recorded levels and don't reuse a different form's panel.
export function changeProfileSpecies(catalog,profile,speciesId){
  if(speciesId===profile.speciesId)return profile;
  const target=catalog.pokemon.get(speciesId);
  if(!target)throw new Error('请确认宝可梦种类与形态');
  const samePartner=evolutionTargets(catalog,profile).some(s=>s.id===speciesId);
  const ingredients=profile.ingredients.map((id,i)=>target.ingredientOptions[i].some(x=>x.id===id)?id:null);
  return catalog.profile({...profile,speciesId,ingredients,id:samePartner?profile.id:null,carry:null,observedFrequency:null});
}

// A comparison only: retain the individual, not an invented member in the player's box.
export function evolveProfile(catalog,p,targetId){
  const target=evolutionTargets(catalog,p).find(s=>s.id===targetId);
  if(!target)throw new Error('该形态不是此宝可梦可比较的进化形');
  const source=catalog.pokemon.get(p.speciesId),steps=target.evolutionCount-source.evolutionCount;
  const max=MAIN_SKILL_DETAILS[target.mainSkill]?.maxLevel||catalog.data.mainSkills[target.mainSkill]?.values?.length||8;
  const carry=p.carry==null?null:Math.max(1,p.carry+target.carry-source.carry+5*steps);
  const preview=catalog.profile({...p,speciesId:targetId,observedFrequency:null,
    skillLevel:p.skillLevel==null?null:Math.min(max,p.skillLevel+steps),
    carry:null});
  // Derived previews can exceed the manual-entry limit; never clamp or rewrite the source.
  return {...preview,carry};
}

export function evolutionComparison(catalog,p,settings={}){
  return [p,...evolutionTargets(catalog,p).map(s=>evolveProfile(catalog,p,s.id))].map((profile,index)=>{
    const report=production(catalog,profile,settings);
    return {profile,current:index===0,species:catalog.pokemon.get(profile.speciesId),report,
      frequency:profile.level&&profile.nature?actualFrequency(catalog,profile):null,
      carry:carryCapacity(catalog,profile),
      ingredients:report.available?Object.values(report.ingredients).reduce((sum,n)=>sum+n,0):null};
  });
}
