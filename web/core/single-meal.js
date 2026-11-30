import {bestMeal,getRecipe,planMeal} from './food.js';
import {mealWindow} from './meal-planner.js';
import {preparationState} from './preparation.js';

const sum=counts=>Object.values(counts).reduce((a,n)=>a+n,0);
export const sameCounts=(a,b)=>[...new Set([...Object.keys(a||{}),...Object.keys(b||{})])].every(id=>(a?.[id]||0)===(b?.[id]||0));

// Timing only labels a cycle. Estimated team production never becomes bag stock.
export function nextMealSlot(state,now=new Date()) {
  const current=mealWindow(now);
  return current.key===state.completedMeal?mealWindow(current.end).key:current.key;
}
export function needsNewMeal(state,now=new Date()) {
  const saved=state.mealPlanning;
  return !saved||saved.kind!=='single'||saved.status==='cooked'||!saved.forecastAt&&saved.slot!==nextMealSlot(state,now);
}
function args(state,options={}) {
  const currentPlanId=options.currentPlanId&&state.plans.some(p=>p.id===options.currentPlanId)?options.currentPlanId:null;
  return {inventory:state.inventory,settings:state.settings,plans:state.plans,minimum:state.minimum,currentPlanId,
    avoidOtherRecipes:options.avoidOtherRecipes!==false,recipeLevels:state.settings.recipeLevels};
}
export function selectSingleMeal(catalog,state,options={},now=new Date()) {
  state=preparationState(catalog,state,options,now);
  const config=args(state,options),reserved=state.plans.find(p=>p.id===config.currentPlanId),recipeId=reserved?.recipeId||options.recipeId||'auto';
  if(recipeId==='auto')return bestMeal(catalog,config,state.dishType).find(m=>m.usedQuantity>0)||null;
  const recipe=getRecipe(catalog,recipeId);
  if(!recipe||recipe.type!==state.dishType)throw new Error('请选择本周料理类型中的菜谱');
  return planMeal(catalog,{...config,recipeId,recipeLevel:state.settings.recipeLevels[recipeId]||1});
}
export function saveSingleMeal(catalog,state,result,options={},now=new Date(),id=globalThis.crypto.randomUUID()) {
  if(!result)return null;
  const recipe=result.recipe,recipeLevel=state.settings.recipeLevels[recipe.id]||1;
  const forecastAt=options.hours>0?new Date(options.forecastAt||new Date(now).getTime()+options.hours*3600000).toISOString():null;
  return {kind:'single',id,createdAt:new Date(now).toISOString(),slot:forecastAt?mealWindow(forecastAt).key:nextMealSlot(state,now),recipeId:recipe.id,
    currentPlanId:options.currentPlanId||null,avoidOtherRecipes:options.avoidOtherRecipes!==false,hours:options.hours||0,
    status:'planned',used:result.ok?{...result.used}:Object.fromEntries(recipe.ingredients.map(x=>[x.id,x.quantity])),
    recipeLevel,capacity:result.capacity.total,strength:result.ok?result.strength:0,...(forecastAt?{forecastAt}:{})};
}
export function materializeSingleMeal(catalog,state,saved=state.mealPlanning) {
  if(saved?.kind!=='single')return null;
  const actual=fixedMeal(catalog,state,saved);
  if(saved.status==='cooked'||!saved.forecastAt||actual.ok)return actual;
  try{
    const future=preparationState(catalog,state,saved,saved.createdAt),result=fixedMeal(catalog,future,saved);
    return {...result,projected:true,forecastAt:saved.forecastAt,forecastHours:saved.hours};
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
