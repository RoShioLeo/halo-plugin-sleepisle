import {getRecipe,planMeal} from './food.js';
import {completedMealSlots,localMealSlot,localMealTime,firstUncookedWindow,mealWindow,previousMealWindow} from './meal-planner.js';
import {earlierMealUses,MAX_PLANNED_MEAL_USES,preparationDate,preparationState} from './preparation.js';
import {currentForecast} from './week.js';
import {selectWeekMeal} from './week-meal.js';
import {mealStrategy} from './meal-strategy.js';

const sum=counts=>Object.values(counts).reduce((a,n)=>a+n,0);
export const sameCounts=(a,b)=>[...new Set([...Object.keys(a||{}),...Object.keys(b||{})])].every(id=>(a?.[id]||0)===(b?.[id]||0));

// Estimated team production never becomes bag stock.
export function nextMealSlot(state,now=new Date()) {
  return firstUncookedWindow(now,completedMealSlots(state)).key;
}
export function needsNewMeal(state,now=new Date()) {
  const saved=state.mealPlanning;
  if(saved?.kind!=='single'||saved.status==='cooked')return true;
  const slot=localMealSlot(saved);
  if(saved.forecastAt&&Date.parse(localMealTime(saved))>now)return false;
  if(!saved.suggested&&slot===previousMealWindow(now).key&&!completedMealSlots(state).has(slot))return false;
  return slot!==nextMealSlot(state,now);
}
function args(state,options={}) {
  const currentPlanId=options.currentPlanId&&state.plans.some(p=>p.id===options.currentPlanId)?options.currentPlanId:null;
  return {inventory:state.inventory,settings:state.settings,plans:state.plans,minimum:state.minimum,currentPlanId,
    avoidOtherRecipes:options.avoidOtherRecipes!==false,recipeLevels:state.settings.recipeLevels};
}
export function selectSingleMeal(catalog,state,options={},now=new Date()) {
  const forecast=currentForecast(catalog,state);
  const prepared=preparationState(catalog,state,options,now,forecast),config=args(prepared,options);
  const reserved=config.plans.find(p=>p.id===config.currentPlanId),recipeId=reserved?.recipeId||options.recipeId||'auto';
  const type=state.dishType,automatic=recipeId==='auto';
  if(!automatic&&getRecipe(catalog,recipeId)?.type!==type)throw new Error('请选择本周料理类型中的菜谱');
  const supply=forecast.available?forecast.ingredients:null;
  const hours=options.hours||0,at=preparationDate(options,now);
  return selectWeekMeal(catalog,config,type,{now,at,hours,supply,completed:completedMealSlots(state)},mealStrategy(catalog,state,now),automatic?null:recipeId);
}
export function saveSingleMeal(catalog,state,result,options={},now=new Date(),id=globalThis.crypto.randomUUID()) {
  if(!result)return null;
  const recipe=result.recipe,recipeLevel=state.settings.recipeLevels[recipe.id]||1;
  const hours=options.hours||0;
  const forecastAt=options.forecastAt||hours>0?preparationDate(options,now).toISOString():null;
  const previousAt=options.previousAt;
  if(previousAt&&(forecastAt||hours||mealWindow(previousAt).key!==previousMealWindow(now).key||completedMealSlots(state).has(mealWindow(previousAt).key)))throw new Error('上一餐已确认或已过期');
  const selectionMode=options.selectionMode??(options.recipeId==='auto'?'auto':'manual');
  if(!['auto','manual'].includes(selectionMode))throw new Error('选菜模式无效');
  const slot=nextMealSlot(state,previousAt||forecastAt||now);
  return {kind:'single',id,createdAt:new Date(now).toISOString(),slot,slotOffset:new Date(slot).getTimezoneOffset(),recipeId:recipe.id,
    currentPlanId:(result.ok?result.currentPlanId:options.currentPlanId)||null,avoidOtherRecipes:options.avoidOtherRecipes!==false,hours,
    status:'planned',used:result.ok?{...result.used}:Object.fromEntries(recipe.ingredients.map(x=>[x.id,x.quantity])),
    recipeLevel,capacity:result.capacity.total,strength:result.ok?result.strength:0,selectionMode,
    ...(previousAt?{previousAt}:{}),...(forecastAt?{forecastAt}:{}),...(options.manualPreparation?{manualPreparation:true}:{}),...(options.suggested?{suggested:true}:{})};
}
export function replaceSingleMeal(catalog,state,result,options,now){
  const plan=saveSingleMeal(catalog,state,result,options,now);
  const slot=plan?.slot??nextMealSlot(state,preparationDate(options,now));
  state.plannedMealUses=earlierMealUses(state,slot).slice(-MAX_PLANNED_MEAL_USES);
  state.mealPlanning=plan;
}
export function materializeSingleMeal(catalog,state,saved=state.mealPlanning,now=new Date()) {
  if(saved?.kind!=='single')return null;
  if(saved.status==='cooked')return fixedMeal(catalog,state,saved);
  const target=localMealSlot(saved);
  const stockAt=hours=>preparationState(catalog,state,{hours,forecastAt:target},now);
  const prepared=stockAt(0),actual=fixedMeal(catalog,prepared,saved);
  if(prepared.hasEarlierMealUses)Object.assign(actual,{projected:true,hasEarlierMealUses:true});
  if(!saved.forecastAt||!saved.hours||actual.ok||target<mealWindow(now).key)return actual;
  try{
    const result=fixedMeal(catalog,stockAt(saved.hours),saved);
    return {...result,projected:true,hasEarlierMealUses:prepared.hasEarlierMealUses,forecastAt:saved.forecastAt,forecastHours:saved.hours};
  }catch{return {...actual,projected:true,issues:[...actual.issues,'本周队伍资料未完整，暂不能估算备料']};}
}
function fixedMeal(catalog,state,saved){
  const recipe=getRecipe(catalog,saved.recipeId),base=Object.fromEntries(recipe.ingredients.map(x=>[x.id,x.quantity]));
  const extraCaps=Object.fromEntries([...catalog.ingredients.keys()].map(id=>[id,Math.max(0,(saved.used[id]||0)-(base[id]||0))]));
  if(saved.status==='cooked')return {ok:true,cooked:true,planId:saved.id,recipe,recipeLevel:saved.recipeLevel,
    capacity:{total:saved.capacity},used:{...saved.used},usedQuantity:sum(saved.used),strength:saved.strength,base,extra:extraCaps};
  const result=planMeal(catalog,{...args(state,saved),recipeId:recipe.id,recipeLevel:state.settings.recipeLevels[recipe.id]||1,
    extraCaps,extraLimit:sum(extraCaps)});
  const shortages=Object.entries(saved.used).filter(([id,n])=>(state.inventory[id]||0)<n)
    .map(([id,n])=>catalog.ingredients.get(id).name+'缺少 '+(n-(state.inventory[id]||0)));
  if(!result.ok||!sameCounts(result.used,saved.used))return {...result,ok:false,planId:saved.id,used:{...saved.used},base,
    extra:extraCaps,issues:shortages.length?shortages:result.issues||['当前条件无法使用原定用料，可调整用料或换菜。']};
  return {...result,planId:saved.id};
}
