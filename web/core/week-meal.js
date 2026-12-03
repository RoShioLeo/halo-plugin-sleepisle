import {bestMeal,planMeal,potCapacity,reserveInventory} from './food.js';
import {firstUncookedWindow,mealWindow,nextMealTime,validMealHours} from './meal-planner.js';
import {weekKey} from './week.js';
import {bestMealScenario,mealOrder,scoreMeal} from './meal-strategy.js';
import {weekMenus} from './week-menu.js';

function sundayAt(window){
  const day=new Date(window.start);
  day.setHours(day.getHours()-4);
  return day.getDay()===0;
}

function remainingSlots(settings,{now,at,hours,supply,completed},first) {
  const week=weekKey(now),mealHours=validMealHours(settings.mealHours)?settings.mealHours:[8,12,18];
  if(!supply||weekKey(first.start)!==week)return [];

  const daily=Object.entries(supply).filter(([,quantity])=>quantity>0);
  const arrivalCount=(rate,elapsed)=>Math.floor(rate*elapsed/24);
  const slots=[];
  let previous={};
  for(let date=nextMealTime(first,mealHours);weekKey(date)===week;date=nextMealTime(mealWindow(date),mealHours)){
    const window=mealWindow(date);
    if(completed.has(window.key))continue;
    const elapsed=hours+(date-at)/3600000;
    const arrivals=Object.fromEntries(daily.map(([id,rate])=>[id,arrivalCount(rate,elapsed)-arrivalCount(rate,hours)]));
    const additions=Object.fromEntries(daily.map(([id])=>[id,arrivals[id]-(previous[id]||0)]));
    const futureSettings={...settings,actualPot:null,skillBonus:0,eventPotBonus:0,sunday:sundayAt(window)};
    slots.push({arrivals,additions,settings:futureSettings,capacity:potCapacity(futureSettings).total});
    previous=arrivals;
  }
  return slots;
}

function reserveForTarget(config,protectedTargets,target,arrived) {
  const minimum={...config.minimum};
  for(const {id,quantity} of target.recipe.ingredients){
    const stillNeeded=quantity-(target.slot.arrivals[id]||0)+(arrived[id]||0);
    if(stillNeeded>0)minimum[id]=(protectedTargets[id]||0)+stillNeeded;
  }
  return minimum;
}

function pick(catalog,type,config,inventory,settings,minimum,recipeId,compare) {
  const args={...config,inventory,settings,minimum};
  if(recipeId)return planMeal(catalog,{...args,recipeId,recipeLevel:config.recipeLevels[recipeId]||1});
  return bestMeal(catalog,args,type,compare).find(meal=>meal.usedQuantity>0);
}

function estimateWeek(catalog,type,config,slots,first,protectedTargets,strategy,firstSunday,target=null) {
  const score={first,energy:0,sundayEnergy:0,practice:0,targetExperience:0},counts={...strategy.counts};
  const compare=mealOrder(strategy.policy,strategy.targetId,counts);
  scoreMeal(score,first,firstSunday,counts,strategy.targetId);
  let inventory={...first.remaining};
  for(const slot of slots){
    for(const [id,quantity] of Object.entries(slot.additions))inventory[id]=Math.min(9999,(inventory[id]||0)+quantity);
    const isTarget=slot===target?.slot;
    const minimum=target&&!isTarget?reserveForTarget(config,protectedTargets,target,slot.arrivals):config.minimum;
    const meal=pick(catalog,type,config,inventory,slot.settings,minimum,isTarget?target.recipe.id:null,compare);
    if(isTarget){
      if(!meal?.ok)return null;
      target=null;
    }
    if(!meal?.ok)continue;
    inventory=meal.remaining;
    scoreMeal(score,meal,slot.settings.sunday,counts,strategy.targetId);
  }
  return score;
}

function* candidateHolds(catalog,type,config,slots,protectedTargets,immediate,recipeId,compare){
  for(const recipe of catalog.recipes.values()){
    if(recipe.type!==type)continue;
    const tested=new Set();
    for(const slot of slots){
      if(recipe.quantity>slot.capacity||recipe.ingredients.some(({id,quantity})=>
        Math.min(9999,(config.inventory[id]||0)+(slot.arrivals[id]||0))<quantity+(protectedTargets[id]||0)))continue;

      const target={recipe,slot},minimum=reserveForTarget(config,protectedTargets,target,{});
      if(recipe.ingredients.every(({id})=>(immediate.remaining[id]||0)>=Math.min(config.inventory[id]||0,minimum[id]||0)))break;
      const signature=JSON.stringify(minimum);
      if(tested.has(signature))continue;
      tested.add(signature);
      const first=pick(catalog,type,config,config.inventory,config.settings,minimum,recipeId,compare);
      if(first?.ok&&first.usedQuantity)yield {first,target};
      if(tested.size>=2)break;
    }
  }
}

function protectNextServing(catalog,config,slots,hard,strategy,meal){
  const target=catalog.recipes.get(strategy.targetId),next=slots[0];
  if(!next||!target||!['balanced','target'].includes(strategy.mode)||target.quantity>next.capacity||
      (config.recipeLevels[target.id]||1)>=70)return meal;
  const caps={};
  for(const {id,quantity} of target.ingredients){
    const arrivals=next.additions[id]||0;
    const free=(config.inventory[id]||0)-(hard[id]||0)-(meal.base[id]||0);
    if(free+arrivals<quantity)return meal;
    // Keep the next serving within reach if a forecast delivery is one unit short.
    caps[id]=Math.max(0,free-Math.max(0,quantity-Math.max(0,arrivals-1)));
  }
  if(!Object.entries(caps).some(([id,limit])=>(meal.extra[id]||0)>limit))return meal;
  const safe=planMeal(catalog,{...config,recipeId:meal.recipe.id,recipeLevel:meal.recipeLevel,
    minimum:meal.reserve.target,extraLimit:meal.usedQuantity-meal.recipe.quantity,extraCaps:caps});
  return safe.ok&&safe.usedQuantity===meal.usedQuantity?safe:meal;
}

// Try ordinary cooking and deliberate holds through the remaining meal slots.
// The estimate is discarded after selecting the first meal.
export function selectWeekMeal(catalog,config,type,timing,strategy,recipeId=null) {
  const firstWindow=firstUncookedWindow(timing.at,timing.completed);
  const slots=remainingSlots(config.settings,timing,firstWindow);
  const firstSunday=config.settings.sunday||sundayAt(firstWindow);
  const protectedTargets=reserveInventory(catalog,config.inventory,config.plans,config.minimum).target;
  const training=strategy.mode==='balanced'?(strategy.targetId?'target':'even'):strategy.mode;
  const policies=new Set(strategy.mode==='balanced'?['energy',training,'even']:['energy',training]),scenarios=[];
  for(const policy of policies){
    const compare=mealOrder(policy,strategy.targetId,strategy.counts);
    const immediate=pick(catalog,type,config,config.inventory,config.settings,config.minimum,recipeId,compare);
    if(!immediate?.ok||!immediate.usedQuantity)return immediate||null;
    const objective={...strategy,policy};
    const evaluate=(first,target)=>estimateWeek(catalog,type,config,slots,first,protectedTargets,objective,firstSunday,target);
    scenarios.push(evaluate(immediate));
    for(const {first,target} of candidateHolds(catalog,type,config,slots,protectedTargets,immediate,recipeId,compare)){
      const scenario=evaluate(first,target);
      if(scenario)scenarios.push(scenario);
    }
  }
  scenarios.push(...weekMenus(catalog,config,type,slots,protectedTargets,strategy,firstSunday,recipeId));
  return protectNextServing(catalog,config,slots,protectedTargets,strategy,bestMealScenario(scenarios,strategy).first);
}
