import { effects, production } from './math.js';
import { recipeEnergy, potCapacity, mixedRecipe } from './food.js';
function energyMean(start,heal) {
  let energy=Math.min(100,start),sum=0;
  for(let minute=0;minute<930;minute++) {
    sum+=energy>80?1/0.45:energy>60?1/0.52:energy>40?1/0.58:energy>0?1/0.71:1;
    energy=Math.max(0,Math.min(150,energy-0.1+heal/930));
  }
  return sum/930;
}
export function forecastTeam(catalog,members,settings={}) {
  const bonus=members.reduce((a,p)=>a+effects(catalog,p.subskills,p.level||1).helpingBonus,0);
  let reports=members.map(p=>production(catalog,p,settings,bonus-effects(catalog,p.subskills,p.level||1).helpingBonus));
  if(reports.some(x=>!x.available))return {available:false,missing:reports.flatMap(x=>x.missing||[])};
  // Fixed-schedule expected healing approximation, not a random minute-by-minute simulator.
  for(let pass=0;pass<2;pass++) {
    let shared=0;
    reports.forEach(r=>{if(r.effect.kind==='teamEnergy')shared+=r.triggers*r.effect.amount;else if(r.effect.kind==='randomEnergy')shared+=r.triggers*r.effect.amount/Math.max(1,members.length);});
    reports=members.map((p,i)=>{
      const n=catalog.natures.get(p.nature),self=reports[i].effect.kind==='selfEnergy'?reports[i].triggers*reports[i].effect.amount:0;
      const baseline=energyMean(100*n.energy,0),withHealing=energyMean(100*n.energy,(shared+self)*n.energy);
      return production(catalog,p,settings,bonus-effects(catalog,p.subskills,p.level).helpingBonus,Math.max(1,withHealing/baseline));
    });
  }
  const ingredients={};
  reports.forEach(r=>Object.entries(r.ingredients).forEach(([id,n])=>ingredients[id]=(ingredients[id]||0)+n));
  return {available:true,members:members.map((p,i)=>({profile:p,...reports[i]})),ingredients,
    berryEnergy:reports.reduce((a,x)=>a+x.berryEnergy,0),skillEnergy:reports.reduce((a,x)=>a+x.directSkillEnergy,0),
    warnings:[...new Set(reports.map(x=>x.warning).filter(Boolean).concat(reports.some(x=>x.effect.kind==='ingredients')?['随机技能食材未计入持续料理供给']:[]))]};
}
function menu(catalog,supply,type,pot,levels={},targetId=null) {
  const recipes=[...catalog.recipes.values()].filter(r=>r.type===type&&r.quantity<=pot)
    .map(r=>({...r,value:recipeEnergy(catalog,r,levels[r.id]||1)})).sort((a,b)=>b.value-a.value);
  let best={energy:0,meals:[],targetMeals:0,remaining:supply};
  const starters=targetId?recipes.filter(r=>r.id===targetId):recipes;
  for(const starter of [...starters,mixedRecipe(type)]) {
    const remaining={...supply},meals=[];let mainEnergy=0,targetMeals=0,slots=0;
    for(let i=0;i<3;i++) {
      const can=r=>r.ingredients.every(x=>(remaining[x.id]||0)+1e-7>=x.quantity);
      const desired=(i===0&&!starter.mixed&&can(starter))?starter:null;
      const target=targetId?recipes.find(r=>r.id===targetId&&can(r)):null;
      const selected=desired||target||recipes.find(can)||mixedRecipe(type);
      for(const item of selected.ingredients)remaining[item.id]-=item.quantity;
      mainEnergy+=selected.value||0;slots+=pot-selected.quantity;
      if(selected.id===targetId)targetMeals++;
      meals.push({id:selected.id,name:selected.name,mixed:Boolean(selected.mixed)});
    }
    let filler=0;
    for(const ing of [...catalog.ingredients.values()].sort((a,b)=>b.energy-a.energy)) {
      const quantity=Math.min(slots,Math.floor((remaining[ing.id]||0)+1e-7));
      if(quantity>0){filler+=quantity*ing.energy;slots-=quantity;remaining[ing.id]-=quantity;}
    }
    const energy=mainEnergy+filler;
    if((targetId&&targetMeals>best.targetMeals)||((!targetId||targetMeals===best.targetMeals)&&energy>best.energy))best={energy,mainEnergy,filler,meals,targetMeals,remaining};
  }
  return best;
}
export function evaluateTeam(catalog,members,settings,type,targetId=null) {
  const forecast=forecastTeam(catalog,members,settings);
  if(!forecast.available)return forecast;
  // Planning multiple meals uses routine capacity, not a one-meal manually observed expansion.
  const capacity=potCapacity({...settings,actualPot:null,skillBonus:0,eventPotBonus:0,sunday:false}).total;
  const cooking=menu(catalog,forecast.ingredients,type,capacity,settings.recipeLevels||{},targetId);
  const area=1+(Number(settings.areaBonus)||0)/100;
  const ingredientEnergy=Object.entries(forecast.ingredients).reduce((sum,[id,n])=>sum+n*catalog.ingredients.get(id).energy,0);
  const totalEnergy=forecast.berryEnergy+forecast.skillEnergy+cooking.energy*area,mode=settings.teamMode||'balanced';
  return {...forecast,cooking,capacity,ingredientEnergy,totalEnergy,mode,score:mode==='berries'?forecast.berryEnergy:mode==='ingredients'?ingredientEnergy:totalEnergy};
}
export function recommendTeams(catalog,{profiles,currentTeam=[],locked=[],excluded=[],settings={},type='curry',targetId=null}) {
  const mode=settings.teamMode||'balanced';
  if(!['balanced','berries','ingredients'].includes(mode))throw new Error('推荐方向无效');
  if(mode==='berries')targetId=null;
  if(locked.length>5||new Set(locked).size!==locked.length)throw new Error('锁定成员不能重复或超过五只');
  if(locked.some(id=>excluded.includes(id)))throw new Error('同一个体不能同时锁定和排除');
  const invalid=[],pool=[];
  for(const p of profiles.filter(p=>p.eligible!==false&&!excluded.includes(p.id))) {
    const r=production(catalog,p,settings);
    if(r.available)pool.push({profile:p,report:r});else invalid.push({id:p.id,name:catalog.pokemon.get(p.speciesId).name,missing:r.missing});
  }
  for(const id of locked)if(!pool.some(x=>x.profile.id===id))throw new Error('锁定个体未录入、已排除或实际资料不完整');
  if(!pool.length)return {teams:[],invalid,missingSlots:5,baseline:null};
  const size=Math.min(5,pool.length),seeds=[...catalog.recipes.values()].filter(r=>r.type===type&&(!targetId||r.id===targetId));
  seeds.push(mixedRecipe(type));
  const found=new Map(),baselineMembers=currentTeam.map(id=>profiles.find(p=>p.id===id)).filter(Boolean);
  const baseline=baselineMembers.length?evaluateTeam(catalog,baselineMembers,settings,type,targetId):null;
  for(const recipe of seeds) {
    const members=locked.map(id=>pool.find(x=>x.profile.id===id)),stock={};
    const add=x=>Object.entries(x.report.ingredients).forEach(([id,n])=>stock[id]=(stock[id]||0)+n);
    members.forEach(add);
    while(members.length<size) {
      let best=null,bestValue=-Infinity;
      for(const item of pool) {
        if(members.some(x=>x.profile.id===item.profile.id))continue;
        let fit=0;
        for(const ingredient of recipe.ingredients) {
          const needed=ingredient.quantity*3;
          fit+=(Math.min(1,((stock[ingredient.id]||0)+(item.report.ingredients[ingredient.id]||0))/needed)-Math.min(1,(stock[ingredient.id]||0)/needed))/Math.max(1,recipe.ingredients.length);
        }
        const support=item.report.effect.kind==='teamEnergy'?item.report.triggers*item.report.effect.amount*50:0;
        const ingredientValue=Object.entries(item.report.ingredients).reduce((sum,[id,n])=>sum+n*catalog.ingredients.get(id).energy,0);
        const fitValue=fit*recipeEnergy(catalog,recipe,settings.recipeLevels?.[recipe.id]||1)*3;
        const value=mode==='berries'?item.report.berryEnergy+support:mode==='ingredients'?ingredientValue+fitValue+support:item.report.berryEnergy+item.report.directSkillEnergy+fitValue+support;
        if(value>bestValue){best=item;bestValue=value;}
      }
      members.push(best);add(best);
    }
    const ids=members.map(x=>x.profile.id).sort(),key=ids.join('|');
    if(!found.has(key)) {
      const value=evaluateTeam(catalog,members.map(x=>x.profile),settings,type,targetId);
      found.set(key,{ids,...value});
    }
  }
  const teams=[...found.values()].sort((a,b)=>(targetId?b.cooking.targetMeals-a.cooking.targetMeals:0)||b.score-a.score).slice(0,5);
  for(const team of teams) {
    team.added=team.ids.filter(id=>!currentTeam.includes(id));
    team.removed=currentTeam.filter(id=>!team.ids.includes(id));
    team.delta=baseline?.available?team.score-baseline.score:null;
  }
  return {teams,baseline,invalid,missingSlots:5-size,method:'recipe-seeded-greedy',
    note:'日均期望情景；回复活力为固定日程近似，未预测未来扩锅，不保证每餐前刚好收齐。'};
}
