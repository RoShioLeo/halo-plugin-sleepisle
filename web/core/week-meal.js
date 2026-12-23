import {availableMeals,bestMeal,consumeReservation,mixedRecipe,planMeal,potCapacity,reserveInventory} from './food.js';
import {firstUncookedWindow,mealWindow,nextMealTime,validMealHours} from './meal-planner.js';
import {weekKey} from './week.js';
import {bestMealScenario,firstMealPriority,mealOrder,scoreMeal} from './meal-strategy.js';
import {evaluateWeekMenu,weekMenus} from './week-menu.js';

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
    // Backfilling a meal starts with today's real bag. Elapsed hours before now cannot arrive twice.
    const elapsed=hours+Math.max(0,date-Math.max(now,at))/3600000;
    const arrivals=Object.fromEntries(daily.map(([id,rate])=>[id,arrivalCount(rate,elapsed)-arrivalCount(rate,hours)]));
    const additions=Object.fromEntries(daily.map(([id])=>[id,arrivals[id]-(previous[id]||0)]));
    const futureSettings={...settings,actualPot:null,skillBonus:0,eventPotBonus:0,sunday:window.sunday};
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

function pick(catalog,type,config,inventory,slot,minimum,recipeId,compare) {
  const args={...config,inventory,settings:slot.settings,plans:slot.plans,currentPlanId:slot.currentPlanId,minimum};
  if(recipeId)return planMeal(catalog,{...args,recipeId,recipeLevel:config.recipeLevels[recipeId]||1});
  return bestMeal(catalog,args,type,compare).find(meal=>meal.usedQuantity>0);
}

function estimateWeek(catalog,type,config,slots,first,protectedTargets,strategy,target=null) {
  const score={first,energy:0,sundayEnergy:0,practice:0,targetExperience:0},counts={...strategy.counts};
  const compare=mealOrder(strategy.policy,strategy.targetId,counts);
  scoreMeal(score,first,slots[0].sunday,counts,strategy.targetId);
  if(slots.length===1)return score;
  const menu=[first.recipe],mixed=mixedRecipe(type);
  let inventory={...first.remaining};
  for(const slot of slots.slice(1)){
    for(const [id,quantity] of Object.entries(slot.additions))inventory[id]=Math.min(9999,(inventory[id]||0)+quantity);
    const isTarget=slot===target?.slot;
    const minimum=target&&!isTarget?reserveForTarget(config,protectedTargets,target,slot.arrivals):config.minimum;
    const meal=pick(catalog,type,config,inventory,slot,minimum,isTarget?target.recipe.id:null,compare);
    if(isTarget){
      if(!meal?.ok)return null;
      target=null;
    }
    menu.push(meal?.ok?meal.recipe:mixed);
    if(!meal?.ok)continue;
    inventory=meal.remaining;
    scoreMeal(score,meal,slot.settings.sunday,counts,strategy.targetId);
  }
  return evaluateWeekMenu(catalog,config,slots,menu,protectedTargets,strategy);
}

function* candidateHolds(catalog,type,config,slots,protectedTargets,immediate,recipeId,compare){
  for(const recipe of catalog.recipes.values()){
    if(recipe.type!==type)continue;
    const tested=new Set();
    for(const slot of slots.slice(1)){
      if(recipe.quantity>slot.capacity||recipe.ingredients.some(({id,quantity})=>
        Math.min(9999,(config.inventory[id]||0)+(slot.arrivals[id]||0))<quantity+(protectedTargets[id]||0)))continue;

      const target={recipe,slot},minimum=reserveForTarget(config,protectedTargets,target,{});
      if(recipe.ingredients.every(({id})=>(immediate.remaining[id]||0)>=Math.min(config.inventory[id]||0,minimum[id]||0)))break;
      const signature=JSON.stringify(minimum);
      if(tested.has(signature))continue;
      tested.add(signature);
      const first=pick(catalog,type,config,config.inventory,slots[0],minimum,recipeId,compare);
      if(first?.ok&&first.usedQuantity)yield {first,target};
      if(tested.size>=2)break;
    }
  }
}

// Try ordinary cooking and deliberate holds through the remaining meal slots.
// The estimate is discarded after selecting the first meal.
export function selectWeekMeal(catalog,config,type,timing,strategy,recipeId=null) {
  const firstWindow=firstUncookedWindow(timing.at,timing.completed);
  const firstSunday=firstWindow.sunday;
  const futurePlans=config.currentPlanId?consumeReservation(config.plans,config.currentPlanId):config.plans;
  const first={additions:{},settings:config.settings,capacity:potCapacity(config.settings).total,sunday:firstSunday,
    plans:config.plans,currentPlanId:config.currentPlanId};
  const future=remainingSlots(config.settings,timing,firstWindow).map(slot=>({...slot,sunday:slot.settings.sunday,plans:futurePlans,currentPlanId:null}));
  const slots=[first,...future];
  const protectedTargets=reserveInventory(catalog,config.inventory,futurePlans,config.minimum).target;
  const priority=firstMealPriority(catalog,type,config.recipeLevels,strategy,recipeId);
  const choices=recipeId?[planMeal(catalog,{...config,recipeId})]:
    availableMeals(catalog,config,type).filter(meal=>meal.usedQuantity>0);
  if(!choices[0]?.ok||!choices[0].usedQuantity)return choices[0]||null;
  const training=strategy.mode==='balanced'?(strategy.targetId?'target':'even'):strategy.mode;
  const policies=new Set(strategy.mode==='balanced'?['energy',training,'even']:['energy',training]),scenarios=[];
  for(const policy of policies){
    const compare=mealOrder(policy,strategy.targetId,strategy.counts);
    const ranked=choices.slice().sort(compare),immediate=ranked[0];
    const evaluate=(meal,target)=>{
      const result=estimateWeek(catalog,type,config,slots,meal,protectedTargets,{...strategy,policy},target);
      if(result)scenarios.push(result);
    };
    evaluate(immediate);
    for(const hold of candidateHolds(catalog,type,config,slots,protectedTargets,immediate,recipeId,compare)){
      evaluate(hold.first,hold.target);
    }
    // Do not let the ordinary top picks hide a feasible low-level recipe.
    const preferred=ranked.find(priority);
    if(preferred&&preferred!==immediate)evaluate(preferred);
  }
  scenarios.push(...weekMenus(catalog,config,type,slots,protectedTargets,strategy,recipeId));
  if(!scenarios.length)return null;
  const best=bestMealScenario(scenarios,strategy,priority).first;
  return priority(best)?{...best,priority:true}:best;
}
