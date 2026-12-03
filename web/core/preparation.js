import {mealWindow,nextMealTime,validMealHours} from './meal-planner.js';
import {currentForecast,projectedInventory} from './week.js';

export function nextMealPreparation(now=new Date(),hours=[8,12,18],completed=new Set()){
  const mealHours=validMealHours(hours)?hours:[8,12,18];
  let next=nextMealTime(mealWindow(now),mealHours);
  while(completed.has(mealWindow(next).key))next=nextMealTime(mealWindow(next),mealHours);
  return {at:next.toISOString(),hours:roundPreparationHours((next-new Date(now))/3600000),label:mealWindow(next).label};
}

export function roundPreparationHours(hours){
  preparationHours(hours);
  return hours===0?0:Math.max(.5,Math.round(hours*2)/2);
}

export function preparationHours(hours){
  if(!Number.isFinite(hours)||hours<0||hours>168)throw new Error('备餐时间应为 0–168 小时');
  return hours;
}

export function preparationState(catalog,state,options={},now=new Date()){
  const hours=preparationHours(options.hours??0);
  if(!hours)return state;
  const at=new Date(options.forecastAt||new Date(now).getTime()+hours*3600000);
  const nextWindow=mealWindow(at),different=nextWindow.key!==mealWindow(now).key;
  const day=new Date(nextWindow.start);day.setHours(day.getHours()-4);
  const forecast=currentForecast(catalog,state),stock=projectedInventory(state.inventory,forecast,hours);
  return {...state,inventory:stock.inventory,settings:{...state.settings,sunday:day.getDay()===0,
    ...(different?{actualPot:null,skillBonus:0,eventPotBonus:0}:{})}};
}

export function rebasePreparation(state,now=new Date()){
  const plan=state.mealPlanning;
  if(plan?.kind==='single'&&plan.status==='planned'&&plan.forecastAt)
    plan.hours=Math.max(0,Math.min(168,(Date.parse(plan.forecastAt)-new Date(now).getTime())/3600000));
}
