import { UNLOCKS,integer } from './catalog.js';
import {helperEventEffects} from './team-event-rules.js';
export const MODEL_VERSION='efficiency-1';
export function effects(catalog, subskills, level) {
  const value={speed:0,ingredient:0,skill:0,berries:0,carry:0,helpingBonus:0,skillLevel:0,energyBonus:0};
  subskills.forEach((id,i)=>{
    if(id && level>=UNLOCKS[i]) for(const [key,n] of Object.entries(catalog.subskills.get(id).effects))value[key]+=n;
  });
  return value;
}
const berryYield=(species,fx)=>(species.specialty==='Berries'||species.specialty==='All'?2:1)+fx.berries;
export function berriesPerHelp(catalog,p,level=p.level){return berryYield(catalog.pokemon.get(p.speciesId),effects(catalog,p.subskills,level));}
export function missingFor(catalog,p,level,production=false) {
  const reasons=[],s=catalog.pokemon.get(p.speciesId);
  if(!s?.available)reasons.push('该种类尚未实装或基础参数待补齐');
  if(!p.nature)reasons.push('缺少性格');
  UNLOCKS.forEach((n,i)=>{if(level>=n&&!p.subskills[i])reasons.push('缺少 Lv.'+n+' 副技能');});
  if(production) {
    if(!p.level)reasons.push('缺少实际等级');
    if(!p.skillLevel)reasons.push('缺少主技能等级');
    catalog.ingredientSlots(p,level).forEach(x=>{if(x.active&&!x.id)reasons.push('缺少第 '+x.slot+' 食材槽');});
  }
  return reasons;
}
export function frequency(catalog,p,level=p.level,teamHelpingBonus=0,externalFactor=1) {
  const s=catalog.pokemon.get(p.speciesId),n=catalog.natures.get(p.nature),e=effects(catalog,p.subskills,level);
  let ribbon=1;
  if(s.evolutionLeft>0 && p.ribbon>=2)ribbon = s.evolutionLeft>=2 ? (p.ribbon>=4?0.75:0.89) : (p.ribbon>=4?0.88:0.95);
  return Math.max(1,Math.floor(s.frequency*(1-(level-1)*0.002)*n.speed*(1-Math.min(0.35,e.speed+0.05*(e.helpingBonus+teamHelpingBonus)))*ribbon*externalFactor));
}
// A recorded panel interval is the individual's baseline, before external team/camp modifiers.
// Keep grading on the common catalog baseline and discard overrides for level projections.
export function actualFrequency(catalog,p,teamHelpingBonus=0,externalFactor=1) {
  const base=frequency(catalog,p,p.level),adjusted=frequency(catalog,p,p.level,teamHelpingBonus,externalFactor);
  return p.observedFrequency?Math.max(1,Math.floor(p.observedFrequency*adjusted/base)):adjusted;
}
const energyCache=new Map();
export function energyMean(start,heal=0) {
  const key=start+':'+heal;if(energyCache.has(key))return energyCache.get(key);
  let energy=Math.min(150,start),sum=0;
  for(let minute=0;minute<930;minute++) {
    sum+=energy>80?1/0.45:energy>60?1/0.52:energy>40?1/0.58:energy>0?1/0.66:1;
    energy=Math.max(0,Math.min(150,energy-0.1+heal/930));
  }
  const result=sum/930;if(energyCache.size>8192)energyCache.clear();energyCache.set(key,result);return result;
}
export const wakingEnergy=(nature,bonus=0,ownBonus=false)=>Math.min(ownBonus?105:100,100*nature.energy*(1+bonus));
export function rates(catalog,p,level=p.level,otherHelpingBonus=0) {
  const s=catalog.pokemon.get(p.speciesId),n=catalog.natures.get(p.nature),e=effects(catalog,p.subskills,level);
  const f=frequency(catalog,p,level,otherHelpingBonus);
  const ingredient=Math.min(1,s.ingredientRate*n.ingredient*(1+e.ingredient));
  const skill=Math.min(1,s.skillRate*n.skill*(1+e.skill));
  const berryCount=berryYield(s,e);
  return {frequency:f,ingredient,skill,berryCount,
    berryEfficiency:3600/f*(1-ingredient)*berryCount,
    ingredientEfficiency:3600/f*ingredient,
    skillEfficiency:3600/f*skill};
}
const referenceCache=new WeakMap();
export function bestEfficiency(catalog,speciesId,level,metric) {
  let cache=referenceCache.get(catalog);
  if(!cache){cache=new Map();referenceCache.set(catalog,cache);}
  const key=speciesId+':'+level+':'+metric;
  if(cache.has(key))return cache.get(key);
  const relevant={
    berry:['Berry Finding S','Helping Speed S','Helping Speed M','Helping Bonus'],
    ingredient:['Ingredient Finder S','Ingredient Finder M','Helping Speed S','Helping Speed M','Helping Bonus'],
    skill:['Skill Trigger S','Skill Trigger M','Helping Speed S','Helping Speed M','Helping Bonus']
  }[metric];
  const count=UNLOCKS.filter(n=>level>=n).length;
  let best=0;
  for(let mask=0;mask<(1<<relevant.length);mask++) {
    const subs=relevant.filter((_,i)=>mask&(1<<i));
    if(subs.length>count)continue;
    const subskills=Array(5).fill(null);subs.forEach((id,i)=>subskills[i]=id);
    for(const nature of catalog.natures.keys()) {
      const r=rates(catalog,{speciesId,nature,subskills,ribbon:0},level);
      best=Math.max(best,r[metric+'Efficiency']);
    }
  }
  cache.set(key,best);return best;
}
export function grade(catalog,p,level=30,threshold=80) {
  const missing=missingFor(catalog,p,level);
  if(missing.length)return {level,available:false,missing};
  // Efficiency grading normalizes ribbon and external team conditions.
  const r=rates(catalog,{...p,ribbon:0},level),scores={};
  for(const metric of ['berry','ingredient','skill']) {
    const max=bestEfficiency(catalog,p.speciesId,level,metric);
    scores[metric]=max>0?Math.min(100,100*r[metric+'Efficiency']/max):null;
  }
  const specialty=catalog.pokemon.get(p.speciesId).specialty;
  const primary=specialty==='Berries'?'berry':specialty==='Skills'?'skill':specialty==='Ingredients'?'ingredient':'all';
  const score=primary==='all'?null:scores[primary];
  const active=effects(catalog,p.subskills,level),notes=[];
  if(active.helpingBonus)notes.push('帮手奖励的自身加速已计入；对队友的收益在组队中另算');
  if(active.skillLevel)notes.push('技能等级提升影响单次效果和培养投入，不增加触发率');
  if(p.ingredients.includes('tail'))notes.push('具有美味尾巴路线，留用时同时看食材用途');
  if(primary==='all')notes.push('复合专精分别展示三项效率，不强行合成一个分数');
  return {level,available:true,primary,score,scores,rates:r,notes,
    recommendation:score==null?'按用途比较':score>=threshold?'达到留用线':'低于留用线，结合未来与食材用途判断'};
}
export function berryEnergy(catalog,species,level,favorites=[],areaBonus=0,favoriteMultiplier=2) {
  const b=catalog.berries.get(species.berry);
  const raw=Math.max(b.base+level-1,Math.round(b.base*1.025**(level-1)));
  return Math.ceil(Math.ceil(raw*(1+areaBonus/100))*(favorites.includes(b.id)?favoriteMultiplier:1));
}
export function skillEffect(catalog,p) {
  const s=catalog.pokemon.get(p.speciesId),skill=catalog.data.mainSkills[s.mainSkill];
  if(!skill?.values)return {kind:'special',amount:null,name:skill?.name||s.mainSkill};
  return {...skill,amount:skill.values[Math.min(p.skillLevel||1,skill.values.length)-1]};
}
export function profileAtLevel(catalog,p,level) {
  const target=integer(level,1,100,'预览等级');
  const projected={...p,level:target,subskills:[...p.subskills],ingredients:[...p.ingredients]};
  if(target===p.level)return projected;
  projected.observedFrequency=null;
  if(!p.level){projected.carry=null;return projected;}
  // Panel values already include bonuses unlocked at the actual level.
  const current=effects(catalog,p.subskills,p.level),future=effects(catalog,p.subskills,target);
  if(p.carry!=null)projected.carry=Math.max(1,p.carry+future.carry-current.carry);
  if(p.skillLevel!=null)projected.skillLevel=Math.max(1,Math.min(8,p.skillLevel+future.skillLevel-current.skillLevel));
  return projected;
}
export function carryCapacity(catalog,p,settings={}) {
  if(p.carry)return p.carry;
  const s=catalog.pokemon.get(p.speciesId);if(!s?.available||!Number.isFinite(s.carry)||!p.level)return null;
  const expert=settings.expert,main=Boolean(expert?.mainBerry&&expert.mainBerry===s.berry);
  const inferred=s.carry+5*Math.max(0,s.evolutionCount)+([0,1,3,6,8][p.ribbon]||0)+effects(catalog,p.subskills,p.level).carry+(main?expert.carry||0:0);
  return Math.ceil(inferred*(settings.goodCamp?1.2:1));
}
export function production(catalog,p,settings={},otherHelpingBonus=0,extraEnergyFactor=1,otherEnergyBonus=0) {
  const missing=missingFor(catalog,p,p.level||1,true);
  if(missing.length)return {available:false,missing};
  const s=catalog.pokemon.get(p.speciesId),r=rates(catalog,p,p.level,otherHelpingBonus);
  const expert=settings.expert,main=Boolean(expert?.mainBerry&&expert.mainBerry===s.berry),favored=(settings.favorites||[]).includes(s.berry);
  const event=helperEventEffects(settings.teamEventEffects,s);
  const external=(settings.goodCamp?1/1.2:1)*(expert?(main?expert.mainSpeed:favored?1:expert.offSpeed):1);
  r.frequency=actualFrequency(catalog,p,otherHelpingBonus,external);
  if(expert&&favored&&expert.bonus==='skill')r.skill=Math.min(1,r.skill*1.25);
  if(event?.skillTriggerMultiplier)r.skill=Math.min(1,r.skill*event.skillTriggerMultiplier);
  r.berryCount+=event?.berryBonus||0;
  const expertIngredients=expert&&favored&&expert.bonus==='ingredient'?(s.specialty==='Ingredients'?1.5:1):0;
  const ingredientBonus=expertIngredients+(event?.ingredientBonus||0);
  const slots=catalog.ingredientSlots(p).filter(x=>x.active).map(x=>({...x,count:x.count+ingredientBonus}));
  const nature=catalog.natures.get(p.nature),sleepBonus=effects(catalog,p.subskills,p.level).energyBonus+otherEnergyBonus;
  // The manual average is calibrated to a neutral nature after full sleep.
  // Using each nature as its own baseline cancels its recovery difference.
  const waking=wakingEnergy(nature,sleepBonus,effects(catalog,p.subskills,p.level).energyBonus>0),sleepFactor=energyMean(waking)/energyMean(100);
  const energyMultiplier=Math.min(1/0.45,Math.max(1,(Number(settings.energyMultiplier)||1.8)*sleepFactor*extraEnergyFactor));
  const helpsPerDay=86400/r.frequency*energyMultiplier;
  const extras=Object.entries(event?.extraIngredient||{}).filter(([id])=>catalog.ingredients.has(id));
  const avgFood=slots.reduce((a,x)=>a+x.count,0)/slots.length+extras.reduce((sum,[,count])=>sum+count,0);
  const avgBag=(1-r.ingredient)*r.berryCount+r.ingredient*avgFood;
  const baseCarry=carryCapacity(catalog,p,settings);
  const carry=p.carry ? baseCarry : Math.ceil(baseCarry*(event?.carryMultiplier||1))+(event?.carryBonus||0);
  const dayInterval=Math.max(0.5,Number(settings.collectionHours)||3);
  // Standard scenario: 8.5-hour night without collection; remaining time has regular collection.
  const productiveFraction=(15.5/24)*Math.min(1,carry/(helpsPerDay/24*dayInterval*avgBag))+
    (8.5/24)*Math.min(1,carry/(helpsPerDay/24*8.5*avgBag));
  const activeHelps=helpsPerDay*productiveFraction;
  const ingredients={};
  for(const slot of slots)ingredients[slot.id]=(ingredients[slot.id]||0)+activeHelps*r.ingredient/slots.length*slot.count;
  for(const [id,count] of extras)ingredients[id]=(ingredients[id]||0)+activeHelps*r.ingredient*count;
  const berries=helpsPerDay*(1-r.ingredient)*r.berryCount+(helpsPerDay-activeHelps)*r.ingredient*r.berryCount;
  const pity=s.specialty==='Skills'?Math.ceil(142000/s.frequency):78;
  const pityRate=r.skill>0?r.skill/(1-(1-r.skill)**(pity+1)):0;
  const storage=s.specialty==='Skills'||s.specialty==='All'?2:1;
  const ratePerHour=helpsPerDay/24*pityRate;
  const stored=(hours)=>{
    const lambda=ratePerHour*hours*Math.min(1,carry/(helpsPerDay/24*hours*avgBag));
    return storage===1?1-Math.exp(-lambda):2-(2+lambda)*Math.exp(-lambda);
  };
  const triggers=15.5/dayInterval*stored(dayInterval)+stored(8.5);
  const skillBonus=(main?1:0)+(event?.skillLevelBonus||0);
  const effect=skillEffect(catalog,skillBonus?{...p,skillLevel:Math.min(8,p.skillLevel+skillBonus)}:p);
  const field=settings.teamEventEffects?.field;
  if(effect.kind==='shards' && field?.shardMultiplier)effect.amount*=field.shardMultiplier;
  if(effect.kind==='ingredients' && field?.skillIngredientMultiplier)effect.amount*=field.skillIngredientMultiplier;
  const directSkillEnergy=effect.kind==='strength'?triggers*effect.amount*(1+(Number(settings.areaBonus)||0)/100):0;
  return {available:true,rates:r,helpsPerDay,productiveFraction,ingredients,berries,triggers,effect,
    berryEnergy:berries*berryEnergy(catalog,s,p.level,settings.favorites||[],Number(settings.areaBonus)||0,expert?.bonus==='berry'?2.4:2),
    directSkillEnergy,carry,energyMultiplier,wakingEnergy:waking,sleepBonus,
    warning:effect.kind==='special'?'此技能的特殊效果尚未折算；触发效率仍可比较':null};
}
