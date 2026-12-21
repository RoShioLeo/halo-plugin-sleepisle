import {getRecipe,planMeal,potCapacity} from './food.js';
import {mealWindow} from './meal-planner.js';
import {inventoryHours,preparationState,preparationTiming} from './preparation.js';
import {selectSingleMeal} from './single-meal.js';
import {currentForecast} from './week.js';

const minute=60000,hour=60*minute;
// Only consider times inside the chosen meal. The last hour is for the next meal.
export function recommendationWindow(state,draft,now){
  const timing=preparationTiming(state,draft,now);
  if(timing.previousMeal)return null;
  const slot=mealWindow(timing.at);
  const start=Math.max(+now,+slot.start);
  return {start,end:Math.max(start,+slot.end-hour)};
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

export function suggestMealTime(catalog,state,draft,now=new Date()){
  const range=recommendationWindow(state,draft,now);
  if(!range)return null;
  const {start,end}=range,forecast=currentForecast(catalog,state);
  const recipeId=draft.mealRecipe||'auto',manual=recipeId!=='auto';
  const options=at=>({recipeId,forecastAt:new Date(at).toISOString(),hours:forecast.available?inventoryHours(state,at,now):0,
    currentPlanId:draft.currentPlanId||null,avoidOtherRecipes:draft.avoidOtherRecipes!==false});
  const ingredientsAt=(at,whistle=false)=>{
    const s=whistle?withWhistle(state,forecast):state;
    return preparationState(catalog,s,options(at),now,forecast);
  };
  const base=ingredientsAt(start);
  if(draft.currentPlanId&&!base.plans.some(p=>p.id===draft.currentPlanId))return null;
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
    const pot=potCapacity(base.settings);
    const item=recipe.quantity>pot.total&&!pot.manual&&!base.settings.goodCamp?'camp':'whistle';
    const itemAt=earliest(start,end,t=>enough(t,item));
    return {at:null,manual,recipeId,item:itemAt==null?null:item,itemAt,reason:recipe.quantity>pot.total?'锅位不足':'预留时间内难以备齐'};
  }
  // Compare the weekly planner's suggestions, keeping the earliest in a tie.
  let best=null,initial=null,previous='';
  const sample=at=>{
    const s=ingredientsAt(at),key=JSON.stringify(s.inventory);
    if(key===previous)return;
    previous=key;
    const result=selectSingleMeal(catalog,state,options(at),now);
    if(!result?.ok||!result.usedQuantity)return;
    if(at===start)initial=result.strength;
    if(!best||result.strength>best.strength)best={at,recipeId:result.recipe.id,strength:result.strength,used:result.used};
  };
  sample(start);
  if(forecast.available&&end>start){
    const step=30*minute;
    for(let t=Math.floor(start/step)*step+step;t<end;t+=step)sample(t);
    sample(end);
  }
  if(!best)return null;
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
