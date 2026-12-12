export const UNLOCKS = [10, 25, 50, 70, 80];

export function effects(catalog, subskills, level) {
  const value={speed:0,ingredient:0,skill:0,berries:0,carry:0,helpingBonus:0,skillLevel:0,energyBonus:0};
  subskills.forEach((id,i)=>{
    if(id && level>=UNLOCKS[i]) for(const [key,n] of Object.entries(catalog.subskills.get(id).effects))value[key]+=n;
  });
  return value;
}

export function frequency(catalog,p,level=p.level,teamHelpingBonus=0,externalFactor=1) {
  const s=catalog.pokemon.get(p.speciesId),n=catalog.natures.get(p.nature),e=effects(catalog,p.subskills,level);
  let ribbon=1;
  if(s.evolutionLeft>0 && p.ribbon>=2)ribbon = s.evolutionLeft>=2 ? (p.ribbon>=4?0.75:0.89) : (p.ribbon>=4?0.88:0.95);
  return Math.max(1,Math.floor(s.frequency*(1-(level-1)*0.002)*n.speed*(1-Math.min(0.35,e.speed+0.05*(e.helpingBonus+teamHelpingBonus)))*ribbon*externalFactor));
}

export function carryCapacity(catalog,p,settings={}) {
  if(p.carry)return p.carry;
  const s=catalog.pokemon.get(p.speciesId);if(!s?.available||!Number.isFinite(s.carry)||!p.level)return null;
  const expert=settings.expert,main=Boolean(expert?.mainBerry&&expert.mainBerry===s.berry);
  const inferred=s.carry+5*Math.max(0,s.evolutionCount)+([0,1,3,6,8][p.ribbon]||0)+effects(catalog,p.subskills,p.level).carry+(main?expert.carry||0:0);
  return Math.ceil(inferred*(settings.goodCamp?1.2:1));
}

// Compare only personal panel values. Camp, island, teammates and events
// affect production later and must not turn a screenshot into a fixed override.
export function omitMatchingPanelValues(catalog,profile){
  const {level,nature,subskills,carry,observedFrequency}=profile;
  if((carry==null&&observedFrequency==null)||!level||!catalog.pokemon.get(profile.speciesId)?.available)return profile;
  // Use the same currently unlocked effects as the read-only panel.
  const normalized={...profile};
  if(carry!=null&&carry===carryCapacity(catalog,{...profile,carry:null}))normalized.carry=null;
  if(observedFrequency!=null&&nature&&observedFrequency===frequency(catalog,profile))normalized.observedFrequency=null;
  return normalized;
}
