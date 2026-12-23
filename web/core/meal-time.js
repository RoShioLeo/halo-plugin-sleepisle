import {getRecipe,planMeal,potCapacity} from './food.js';
import {mealWindow,mealTimeInWindow,validMealHours} from './meal-planner.js';
import {inventoryHours,preparationState,preparationTiming} from './preparation.js';
import {selectSingleMeal} from './single-meal.js';
import {currentForecast} from './week.js';

const minute=60000,hour=60*minute;
// Use local meal dates: a 01:00 dinner belongs to the preceding evening.
export function recommendationWindow(state,draft,now){
  const timing=preparationTiming(state,draft,now);
  if(timing.previousMeal)return null;
  const slot=mealWindow(timing.at);
  const hours=state.settings?.mealHours;
  const breakfast=validMealHours(hours)?hours[0]:8;
  const earliestStart=slot.index===0&&timing.laterMeal?mealTimeInWindow(slot,breakfast):slot.start;
  const start=Math.max(+now,+earliestStart);
  const cutoff=slot.index===2?+mealTimeInWindow(slot,22):+slot.end-hour;
  return {start,end:Math.max(start,cutoff)};
}

// A whistle only brings forward ordinary team production. Never add expected
// supplies to real inventory or count the separate GO Plus+ helper twice.
function withWhistle(state,forecast){
  const inventory={...state.inventory};
  for(const [id,n] of Object.entries(forecast.ingredients||{})){
    const extra=Math.max(0,Math.floor((n-(forecast.goPlus?.ingredients[id]||0))/8));
    inventory[id]=Math.min(9999,(inventory[id]||0)+extra);
  }
  return {...state,inventory};
}

function earliest(start,end,ready){
  if(ready(start))return start;
  let lo=Math.floor(start/minute),hi=Math.floor(end/minute);
  if(hi<=lo||!ready(hi*minute))return null;
  while(hi-lo>1){
    const mid=Math.floor((lo+hi)/2);
    if(ready(mid*minute))hi=mid;else lo=mid;
  }
  return hi*minute;
}

function* mealTimes(start,end){
  yield start;
  const step=30*minute;
  for(let t=Math.floor(start/step)*step+step;t<end;t+=step)yield t;
  if(end>start)yield end;
}

// Compare later portions of the same dish with the first feasible one.
// Use the planner's actual allocation, including reserves and collision checks.
function chooseServing(portions){
  const first=portions[0];
  let best=first,bestGain=0;
  if(first.usedQuantity===first.capacity)return first;
  for(const meal of portions.slice(1)){
    if(meal.usedQuantity<=first.usedQuantity||meal.strength<=first.strength)continue;
    const wait=(meal.at-first.at)/hour;
    const fill=(meal.usedQuantity-first.usedQuantity)/meal.capacity;
    // Bound the energy gain even when the first pot is nearly empty.
    const energy=(meal.strength-first.strength)/meal.strength;
    const full=meal.usedQuantity===meal.capacity;
    if(!full&&meal.usedQuantity-first.usedQuantity===1)continue;
    const gain=(fill+energy)/2+(full ? .09 : 0)-.025*wait-.045*wait*wait;
    if(gain>bestGain){best=meal;bestGain=gain;}
    if(full)break;
  }
  return best;
}

export function suggestMealTime(catalog,state,draft,now=new Date()){
  const range=recommendationWindow(state,draft,now);
  if(!range)return null;
  const {start,end}=range,forecast=currentForecast(catalog,state);
  const reserved=state.plans.find(p=>p.id===draft.currentPlanId);
  const recipeId=reserved?.recipeId||draft.mealRecipe||'auto',manual=recipeId!=='auto';
  const options=at=>({recipeId,forecastAt:new Date(at).toISOString(),hours:forecast.available?inventoryHours(state,at,now):0,
    currentPlanId:draft.currentPlanId||null,avoidOtherRecipes:draft.avoidOtherRecipes!==false});
  const ingredientsAt=(at,whistle=false)=>{
    const s=whistle?withWhistle(state,forecast):state;
    return preparationState(catalog,s,options(at),now,forecast);
  };
  if(draft.currentPlanId&&(!reserved||!ingredientsAt(start).plans.some(p=>p.id===reserved.id)))return null;
  if(manual){
    const recipe=getRecipe(catalog,recipeId);
    if(!recipe||recipe.type!==state.dishType)return null;
    const enough=(at,item)=>{
      const s=ingredientsAt(at,item==='whistle');
      const settings=item==='camp'?{...s.settings,goodCamp:true}:s.settings;
      const result=planMeal(catalog,{...options(at),settings,inventory:s.inventory,plans:s.plans,minimum:s.minimum,extraLimit:recipe.mixed?1:0});
      return result.ok&&result.usedQuantity>0;
    };
    const at=earliest(start,end,t=>enough(t));
    if(at!=null){
      const item=at-start>=hour&&enough(start,'whistle')?'whistle':null;
      return {at,recipeId,item,itemAt:item?start:null,manual};
    }
    const base=ingredientsAt(start),pot=potCapacity(base.settings);
    const item=recipe.quantity>pot.total&&!pot.manual&&!base.settings.goodCamp?'camp':'whistle';
    const itemAt=earliest(start,end,t=>enough(t,item));
    return {at:null,manual,recipeId,item:itemAt==null?null:item,itemAt,reason:recipe.quantity>pot.total?'锅位不足':'预留时间内难以备齐'};
  }
  // Rank dishes at first availability, then decide how long to wait for
  // extra ingredients without switching away from the chosen recipe.
  const dishes=new Map();
  let chosen=null,bestValue=-Infinity,initial=null,previous='';
  for(const at of mealTimes(start,forecast.available?end:start)){
    const s=ingredientsAt(at),key=JSON.stringify(s.inventory);
    if(key===previous)continue;
    previous=key;
    const result=selectSingleMeal(catalog,state,options(at),now);
    if(!result?.ok||!result.usedQuantity)continue;
    const id=result.recipe.id;
    const serving={at,recipeId:id,strength:result.strength,used:result.used,
      usedQuantity:result.usedQuantity,capacity:result.capacity.total,priority:result.priority};
    if(at===start)initial=result.strength;
    if(!dishes.has(id)){
      dishes.set(id,[]);
      const value=serving.strength/(1+0.10*(at-start)/hour);
      if(!chosen?.priority&&(serving.priority||value>bestValue)){
        chosen=serving;
        bestValue=value;
      }
    }
    dishes.get(id).push(serving);
    if(chosen.priority&&chosen.recipeId===id&&result.emptySlots===0)break;
  }
  if(!chosen)return null;
  const best=chooseServing(dishes.get(chosen.recipeId));
  const {used,...suggestion}=best;
  if(best.at-start>=hour){
    const boosted=ingredientsAt(start,true);
    const target=ingredientsAt(best.at);
    if(Object.keys(used).filter(id=>used[id]>0).every(id=>(boosted.inventory[id]||0)>=(target.inventory[id]||0))){
      suggestion.item='whistle';suggestion.itemAt=start;
    }
  }
  return {...suggestion,manual,initial};
}
