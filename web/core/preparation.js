import {mealWindow,nextMealTime,validMealHours} from './meal-planner.js';
import {currentForecast,projectedInventory} from './week.js';

const HOUR=3600000;
const MAX_HOURS=168;
const boundedHours=(from,to)=>Math.max(0,Math.min(MAX_HOURS,(to-from)/HOUR));

export function inventoryTime(state){
  if(state.inventoryRecordedAt)return Date.parse(state.inventoryRecordedAt);
  // Older archives only recorded the time of a confirmed cook.
  let latest=null;
  for(const meal of state.meals||[]){
    const time=typeof meal?.time==='string'?Date.parse(meal.time):NaN;
    if(Number.isFinite(time)&&(latest===null||time>latest))latest=time;
  }
  return latest;
}

export function nextMealPreparation(now=new Date(),hours=[8,12,18],completed=new Set(),state={}){
  const mealHours=validMealHours(hours)?hours:[8,12,18];
  let next=nextMealTime(mealWindow(now),mealHours);
  while(completed.has(mealWindow(next).key))next=nextMealTime(mealWindow(next),mealHours);
  const at=next.toISOString();
  return {at,hours:roundPreparationHours(preparationTiming(state,{forecastAt:at},now).hours),label:mealWindow(next).label};
}

export function roundPreparationHours(hours){
  preparationHours(hours);
  return hours===0?0:Math.max(.5,Math.round(hours*2)/2);
}

export function preparationHours(hours){
  if(!Number.isFinite(hours)||hours<0||hours>MAX_HOURS)throw new Error('备餐时间应为 0–168 小时');
  return hours;
}

export function preparationTiming(state,{hours,forecastAt}={},now=new Date()){
  const nowMillis=now.getTime();
  const start=inventoryTime(state)??nowMillis;
  const manualHours=hours==null?null:preparationHours(hours);
  const target=forecastAt?Date.parse(forecastAt):Math.min(start,nowMillis)+(manualHours??0)*HOUR;
  const at=new Date(Math.max(nowMillis,target));
  return {at,hours:manualHours??boundedHours(start,at),future:at>now};
}

export function planningPreparation(catalog,state,draft,now){
  const timing=preparationTiming(state,draft,now);
  const manual=draft.hours!=null;
  const canEstimate=!timing.hours||manual||currentForecast(catalog,state).available;
  const hours=canEstimate?timing.hours:0;
  const forecastAt=timing.future||hours>0?timing.at.toISOString():null;
  return {hours,forecastAt,manualPreparation:manual&&!timing.future};
}

export function savedPreparation(plan,now=new Date()){
  if(plan?.status!=='planned')return {hours:null,forecastAt:null};
  if(Date.parse(plan.forecastAt)>now)return {hours:null,forecastAt:plan.forecastAt};
  return {hours:plan.manualPreparation?plan.hours:null,forecastAt:null};
}

export function preparationDate(options,now){
  return new Date(options.forecastAt||new Date(now).getTime()+(options.hours??0)*HOUR);
}

export function preparationState(catalog,state,options={},now=new Date(),forecast=null){
  const hours=preparationHours(options.hours??0);
  const at=preparationDate(options,now);
  const window=mealWindow(at),different=window.key!==mealWindow(now).key;
  if(!hours&&!different)return state;
  const inventory=hours?projectedInventory(state.inventory,forecast??currentForecast(catalog,state),hours).inventory:state.inventory;
  if(!different)return {...state,inventory};
  const day=new Date(window.start);day.setHours(day.getHours()-4);
  return {...state,inventory,settings:{...state.settings,sunday:day.getDay()===0,actualPot:null,skillBonus:0,eventPotBonus:0}};
}

export function rebasePreparation(state,now=new Date()){
  const plan=state.mealPlanning;
  if(plan?.kind!=='single'||plan.status!=='planned'||!plan.forecastAt)return;
  const remaining=boundedHours(inventoryTime(state)??new Date(now).getTime(),Date.parse(plan.forecastAt));
  plan.hours=Math.min(plan.hours,remaining);
}
