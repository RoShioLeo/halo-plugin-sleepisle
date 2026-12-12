import { effects, production,energyMean,wakingEnergy } from './math.js';
import {higherStrengthRecipe} from './food.js';
import {ordinaryCookingCapacity,sustainableCooking,teamRecipeEnergy} from './team-cooking.js';
import {goPlusProduction} from './go-plus.js';
export function forecastTeam(catalog,members,settings={}) {
  const bonus=members.reduce((a,p)=>a+effects(catalog,p.subskills,p.level||1).helpingBonus,0);
  const sleepBonus=members.reduce((a,p)=>a+effects(catalog,p.subskills,p.level||1).energyBonus,0);
  const restBonus=p=>sleepBonus-effects(catalog,p.subskills,p.level||1).energyBonus;
  let reports=members.map(p=>production(catalog,p,settings,bonus-effects(catalog,p.subskills,p.level||1).helpingBonus,1,restBonus(p)));
  if(reports.some(x=>!x.available))return {available:false,missing:reports.flatMap((report,i)=>{
    if(report.available)return [];
    const member=members[i],name=member.nickname||catalog.pokemon.get(member.speciesId).name;
    return [name+'：'+report.missing.join('、')];
  })};
  // Fixed-schedule expected healing approximation, not a random minute-by-minute simulator.
  for(let pass=0;pass<2;pass++) {
    let shared=0;
    reports.forEach(r=>{if(r.effect.kind==='teamEnergy')shared+=r.triggers*r.effect.amount;else if(r.effect.kind==='randomEnergy')shared+=r.triggers*r.effect.amount/Math.max(1,members.length);});
    reports=members.map((p,i)=>{
      const n=catalog.natures.get(p.nature),self=reports[i].effect.kind==='selfEnergy'?reports[i].triggers*reports[i].effect.amount:0;
      const wake=wakingEnergy(n,sleepBonus,effects(catalog,p.subskills,p.level).energyBonus>0),baseline=energyMean(wake),withHealing=energyMean(wake,(shared+self)*n.energy);
      return production(catalog,p,settings,bonus-effects(catalog,p.subskills,p.level).helpingBonus,Math.max(1,withHealing/baseline),restBonus(p));
    });
  }
  const ingredients={};
  reports.forEach(r=>Object.entries(r.ingredients).forEach(([id,n])=>ingredients[id]=(ingredients[id]||0)+n));
  const goPlus=goPlusProduction(catalog,settings);
  if(goPlus)for(const [id,n]of Object.entries(goPlus.ingredients))ingredients[id]=(ingredients[id]||0)+n;
  return {available:true,members:members.map((p,i)=>({profile:p,...reports[i]})),ingredients,
    ...(goPlus?{goPlus}:{}),berryEnergy:reports.reduce((a,x)=>a+x.berryEnergy,0)+(goPlus?.berryEnergy||0),skillEnergy:reports.reduce((a,x)=>a+x.directSkillEnergy,0),
    warnings:[...new Set(reports.map(x=>x.warning).filter(Boolean).concat(reports.some(x=>x.effect.kind==='ingredients')?['随机技能食材未计入持续料理供给']:[]))]};
}
export function evaluateTeam(catalog,members,settings,type,targetId=null) {
  const forecast=forecastTeam(catalog,members,settings);
  if(!forecast.available)return forecast;
  const planned=sustainableCooking(catalog,forecast.ingredients,settings,type,targetId);
  const cooking={energy:planned.energy,targetMeals:planned.targetMeals,meals:planned.meals,plan:planned};
  const ingredientEnergy=Object.entries(forecast.ingredients).reduce((sum,[id,n])=>sum+n*catalog.ingredients.get(id).energy,0);
  const cookingEnergy=cooking.energy,totalEnergy=forecast.berryEnergy+forecast.skillEnergy+cookingEnergy,mode=settings.teamMode||'balanced';
  return {...forecast,cooking,capacity:planned.capacity,ingredientEnergy,cookingEnergy,totalEnergy,mode,periodHours:24,score:mode==='berries'?forecast.berryEnergy:mode==='ingredients'?ingredientEnergy:totalEnergy};
}
export function recommendTeams(catalog,{profiles,currentTeam=[],locked=[],excluded=[],settings={},type='curry',targetId=null}) {
  const mode=settings.teamMode||'balanced';
  if(!['balanced','berries','ingredients'].includes(mode))throw new Error('推荐方向无效');
  if(mode==='berries')targetId=null;
  if(targetId&&(!catalog.recipes.has(targetId)||(type!=='all'&&catalog.recipes.get(targetId).type!==type)))throw new Error('目标料理不属于本周料理类型');
  const capacity=ordinaryCookingCapacity(settings),target=catalog.recipes.get(targetId);
  let blockedTarget=null;
  if(target?.quantity>capacity)blockedTarget={name:target.name,required:target.quantity,capacity};
  else if(target){
    const competing=higherStrengthRecipe(catalog,target,settings.recipeLevels);
    if(competing)blockedTarget={name:target.name,competing:competing.name};
  }
  if(blockedTarget)targetId=null;
  if(locked.length>5||new Set(locked).size!==locked.length)throw new Error('锁定成员不能重复或超过五只');
  if(locked.some(id=>excluded.includes(id)))throw new Error('同一个体不能同时锁定和排除');
  const invalid=[],pool=[];
  for(const p of profiles.filter(p=>p.eligible!==false&&!excluded.includes(p.id))) {
    const report=production(catalog,p,settings);
    if(report.available)pool.push({profile:p,report});else invalid.push({id:p.id,name:catalog.pokemon.get(p.speciesId).name,missing:report.missing});
  }
  for(const id of locked)if(!pool.some(x=>x.profile.id===id))throw new Error('锁定个体未录入、已排除或实际资料不完整');
  if(!pool.length)return {teams:[],invalid,missingSlots:5,baseline:null,blockedTarget};
  const size=Math.min(5,pool.length),fixed=locked.map(id=>pool.find(x=>x.profile.id===id).profile),unlocked=pool.filter(x=>!locked.includes(x.profile.id));
  const key=members=>members.map(p=>p.id).sort().join('|');
  const baselineMembers=currentTeam.map(id=>profiles.find(p=>p.id===id)).filter(Boolean);
  const baseline=baselineMembers.length?evaluateTeam(catalog,baselineMembers,settings,type,targetId):null;
  const compare=(a,b)=>(targetId?b.cooking.targetMeals-a.cooking.targetMeals:0)||b.score-a.score||key(a.members.map(m=>m.profile)).localeCompare(key(b.members.map(m=>m.profile)));
  const possible=(n,k)=>{let count=1;for(let i=1;i<=k;i++){count=count*(n-i+1)/i;if(count>126)return count;}return count;};
  const exact=possible(unlocked.length,size-fixed.length)<=126,found=new Map();
  const keep=members=>{const id=key(members);if(!found.has(id))found.set(id,members);};
  if(exact){
    const visit=(index,members)=>{if(members.length===size){keep(members);return;}for(let i=index;i<=unlocked.length-(size-members.length);i++)visit(i+1,[...members,unlocked[i].profile]);};visit(0,fixed);
  }else{
    const rawValue=x=>mode==='berries'?x.report.berryEnergy:mode==='ingredients'?Object.entries(x.report.ingredients).reduce((s,[id,n])=>s+n*catalog.ingredients.get(id).energy,0):x.report.berryEnergy+x.report.directSkillEnergy+Object.entries(x.report.ingredients).reduce((s,[id,n])=>s+n*catalog.ingredients.get(id).energy,0);
    const selected=new Map();const add=item=>{if(item)selected.set(item.profile.id,item.profile);};
    [...pool].sort((a,b)=>rawValue(b)-rawValue(a)).slice(0,24).forEach(add);
    for(const id of catalog.ingredients.keys())[...pool].filter(x=>x.report.ingredients[id]>0).sort((a,b)=>b.report.ingredients[id]-a.report.ingredients[id]).slice(0,2).forEach(add);
    for(const kind of ['teamEnergy','randomEnergy','selfEnergy'])[...pool].filter(x=>x.report.effect.kind===kind).sort((a,b)=>b.report.triggers*b.report.effect.amount-a.report.triggers*a.report.effect.amount).slice(0,2).forEach(add);
    [...pool].filter(x=>effects(catalog,x.profile.subskills,x.profile.level).helpingBonus).sort((a,b)=>rawValue(b)-rawValue(a)).slice(0,2).forEach(add);
    for(const id of [...locked,...currentTeam])add(pool.find(x=>x.profile.id===id));
    const shortlist=[...selected.values()],cache=new Map(),recipes=[...catalog.recipes.values()].filter(r=>
      (type==='all'||r.type===type)&&r.quantity<=capacity&&(!targetId||r.id===targetId)&&!higherStrengthRecipe(catalog,r,settings.recipeLevels));
    function value(members){
      const id=key(members);if(cache.has(id))return cache.get(id);
      const report=forecastTeam(catalog,members,settings),ingredient=Object.entries(report.ingredients).reduce((s,[id,n])=>s+n*catalog.ingredients.get(id).energy,0);
      let potential=0;
      for(const recipe of recipes){const fit=Math.min(1,...recipe.ingredients.map(x=>(report.ingredients[x.id]||0)/(x.quantity*3)));potential=Math.max(potential,fit*teamRecipeEnergy(catalog,recipe,settings)*3);}
      potential*=settings.teamEventEffects?.field?.cookingMultiplier||1;
      const score=mode==='berries'?report.berryEnergy:mode==='ingredients'?ingredient+(targetId?potential:0):report.berryEnergy+report.skillEnergy+potential;
      cache.set(id,score);return score;
    }
    let beam=[fixed];
    while(beam[0].length<size){
      const expanded=new Map();for(const members of beam)for(const p of shortlist)if(!members.some(x=>x.id===p.id)){const next=[...members,p];expanded.set(key(next),next);}
      beam=[...expanded.values()].sort((a,b)=>value(b)-value(a)||key(a).localeCompare(key(b))).slice(0,8);
    }
    beam.forEach(keep);
    const neighbors=new Map();
    for(const members of beam.slice(0,4))for(let i=0;i<members.length;i++)if(!locked.includes(members[i].id))for(const p of shortlist)if(!members.some(x=>x.id===p.id)){const next=members.map((m,j)=>i===j?p:m);neighbors.set(key(next),next);}
    [...neighbors.values()].sort((a,b)=>value(b)-value(a)||key(a).localeCompare(key(b))).slice(0,16).forEach(keep);
  }
  if(baselineMembers.length===size&&locked.every(id=>currentTeam.includes(id))&&baselineMembers.every(p=>pool.some(x=>x.profile.id===p.id)))keep(baselineMembers);
  const reports=[...found.values()].map(members=>{
    // Preserve an existing captain when retained; ids and rendered members use identical order.
    const captain=currentTeam[0],ordered=[...members].sort((a,b)=>Number(b.id===captain)-Number(a.id===captain));
    return {ids:ordered.map(p=>p.id),...evaluateTeam(catalog,ordered,settings,type,targetId)};
  });
  const teams=reports.sort(compare).slice(0,3);
  for(const team of teams){team.added=team.ids.filter(id=>!currentTeam.includes(id));team.removed=currentTeam.filter(id=>!team.ids.includes(id));team.delta=baseline?.available?team.score-baseline.score:null;}
  return {teams,baseline,blockedTarget,invalid,missingSlots:5-size,method:exact?'exhaustive-owned-combinations':'beam-and-swap',evaluated:reports.length,eligible:pool.length,
    note:'按队伍稳定日产出评估；料理为长期平均份数，不消耗背包库存或预留，不重复计算一次性扩锅与周日容量。'+(exact?'':'较大盒子使用候选搜索与换人优化。')};
}
