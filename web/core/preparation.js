import {completedMealSlots,mealWindow,nextMealTime,validMealHours} from './meal-planner.js';
import {consumeReservation} from './food.js';
import {currentForecast,projectedInventory} from './week.js';

const HOUR=3600000;
const MAX_HOURS=168;
export const MAX_PLANNED_MEAL_USES=21;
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

export function inventoryHours(state,at,now=at){
  return boundedHours(inventoryTime(state)??now.getTime(),at);
}

export function cookingTimeAt(value,now=new Date()){
  if(!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value))throw new Error('请选择料理时间');
  const [hour,minute]=value.split(':').map(Number);
  const at=new Date(now),currentMinute=new Date(now);
  currentMinute.setSeconds(0,0);
  at.setHours(hour,minute,0,0);
  if(at<currentMinute){
    at.setDate(at.getDate()+1);
    at.setHours(hour,minute,0,0);
  }
  return new Date(Math.max(at,now)).toISOString();
}

function nextUncookedMealTime(now,hours,completed){
  const mealHours=validMealHours(hours)?hours:[8,12,18];
  let next=nextMealTime(mealWindow(now),mealHours);
  while(completed.has(mealWindow(next).key))next=nextMealTime(mealWindow(next),mealHours);
  return next;
}

export function nextMealPreparation(now=new Date(),hours=[8,12,18],completed=new Set(),state={}){
  const next=nextUncookedMealTime(now,hours,completed);
  return {at:next.toISOString(),hours:roundPreparationHours(inventoryHours(state,next,now)),label:mealWindow(next).label};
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
  const requestedAt=new Date(Math.max(nowMillis,target)),currentSlot=mealWindow(now).key;
  const completed=completedMealSlots(state),skip=completed.has(mealWindow(requestedAt).key);
  const at=skip?nextUncookedMealTime(requestedAt,state.settings?.mealHours,completed):requestedAt;
  const manualDuration=skip&&manualHours!==0?null:manualHours;
  return {at,hours:manualDuration??boundedHours(start,at),future:at>now,laterMeal:mealWindow(at).key!==currentSlot,currentMealDone:completed.has(currentSlot)};
}

export function planningPreparation(catalog,state,draft,now){
  const timing=preparationTiming(state,draft,now);
  const manual=draft.hours!=null;
  const canEstimate=!timing.hours||manual||currentForecast(catalog,state).available;
  const hours=canEstimate?timing.hours:0;
  const forecastAt=timing.future||hours>0?timing.at.toISOString():null;
  return {hours,forecastAt,manualPreparation:manual&&(hours===0||!timing.future)};
}

export function savedPreparation(plan,now=new Date()){
  if(plan?.status!=='planned')return {hours:null,forecastAt:null};
  const forecastAt=Date.parse(plan.forecastAt)>now?plan.forecastAt:null;
  return {hours:plan.manualPreparation?plan.hours:null,forecastAt};
}

export function preparationDate(options,now){
  return new Date(options.forecastAt||new Date(now).getTime()+(options.hours??0)*HOUR);
}

export function earlierMealUses(state,slot){
  const uses=new Map((state.plannedMealUses||[]).map(use=>[use.slot,use]));
  const plan=state.mealPlanning;
  if(plan?.kind==='single'){
    uses.delete(plan.slot);
    if(plan.status==='planned'&&!plan.suggested&&plan.strength>0){
      const at=plan.forecastAt||plan.createdAt;
      uses.set(plan.slot,{slot:plan.slot,at:at<plan.slot?plan.slot:at,used:plan.used,currentPlanId:plan.currentPlanId||null});
    }
  }
  const completed=completedMealSlots(state),recordedAt=inventoryTime(state);
  return [...uses.values()].filter(use=>use.slot<slot&&!completed.has(use.slot)&&(recordedAt===null||Date.parse(use.at)>=recordedAt))
    .sort((a,b)=>a.slot.localeCompare(b.slot));
}

export function preparationState(catalog,state,options={},now=new Date(),forecast=null){
  const hours=preparationHours(options.hours??0);
  const at=preparationDate(options,now);
  const window=mealWindow(at),current=mealWindow(now),future=window.key>current.key;
  const earlier=earlierMealUses(state,window.key);
  if(!hours&&!future&&!earlier.length&&state.settings.sunday===window.sunday)return state;
  const inventory=hours?projectedInventory(state.inventory,forecast??currentForecast(catalog,state),hours).inventory:{...state.inventory};
  let plans=state.plans;
  for(const use of earlier){
    for(const [id,quantity] of Object.entries(use.used))inventory[id]=Math.max(0,(inventory[id]||0)-quantity);
    if(use.currentPlanId)plans=consumeReservation(plans,use.currentPlanId);
  }
  const settings={...state.settings,sunday:window.sunday};
  if(future){
    Object.assign(settings,{actualPot:null,eventPotBonus:0});
    if(earlier.some(use=>use.slot>=current.key))settings.skillBonus=0;
  }
  return {...state,inventory,settings,plans,hasEarlierMealUses:earlier.length>0};
}

export function rebasePreparation(state,now=new Date()){
  const plan=state.mealPlanning;
  if(plan?.kind!=='single'||plan.status!=='planned'||!plan.forecastAt)return;
  const remaining=boundedHours(inventoryTime(state)??new Date(now).getTime(),Date.parse(plan.forecastAt));
  plan.hours=Math.min(plan.hours,remaining);
}
