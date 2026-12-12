import {completedMealSlots,localMealSlot,localMealTime,mealWindow,previousMealWindow,mealTimeInWindow,nextMealTime,validMealHours} from './meal-planner.js';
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

// The previous slot may be on yesterday's calendar date, including a dinner ending at 04:00.
export function previousMealTime(state,now=new Date()){
  const previous=previousMealWindow(now),plan=state.mealPlanning;
  if(completedMealSlots(state).has(previous.key))return null;
  if(plan?.status==='planned'&&localMealSlot(plan)===previous.key){
    const at=new Date(localMealTime(plan));
    if(at>=previous.start&&at<previous.end)return at.toISOString();
  }
  const hours=state.settings?.mealHours;
  return mealTimeInWindow(previous,(validMealHours(hours)?hours:[8,12,18])[previous.index]).toISOString();
}

export function cookingTimeAt(value,now=new Date(),completed=new Set()){
  if(!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value))throw new Error('请选择料理时间');
  const [hour,minute]=value.split(':').map(Number);
  const previous=previousMealWindow(now);
  const candidate=mealTimeInWindow(previous,hour,minute);
  if(!completed.has(previous.key)&&candidate>=previous.start&&candidate<previous.end)return candidate.toISOString();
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
  const currentSlot=mealWindow(now).key,previous=previousMealWindow(now);
  const completed=completedMealSlots(state);
  const previousMealDone=completed.has(previous.key),currentMealDone=completed.has(currentSlot);
  const previousMeal=Boolean(forecastAt&&!previousMealDone&&target>=previous.start&&target<previous.end);
  if(previousMeal)return {at:new Date(target),hours:0,future:false,laterMeal:false,previousMeal,previousMealDone,currentMealDone};
  const requestedAt=new Date(Math.max(nowMillis,target)),skip=completed.has(mealWindow(requestedAt).key);
  const at=skip?nextUncookedMealTime(requestedAt,state.settings?.mealHours,completed):requestedAt;
  const manualDuration=skip&&manualHours!==0?null:manualHours;
  return {at,hours:manualDuration??boundedHours(start,at),future:at>now,laterMeal:mealWindow(at).key!==currentSlot,previousMeal,previousMealDone,currentMealDone};
}

export function planningPreparation(catalog,state,draft,now){
  const timing=preparationTiming(state,draft,now);
  if(timing.previousMeal)return {hours:0,forecastAt:null,previousAt:timing.at.toISOString(),manualPreparation:true};
  if(draft.forecastAt&&Date.parse(draft.forecastAt)<mealWindow(now).start)throw new Error('这餐已确认或已超出上一餐，请重选餐次');
  const manual=draft.hours!=null;
  const canEstimate=!timing.hours||manual||currentForecast(catalog,state).available;
  const hours=canEstimate?timing.hours:0;
  const forecastAt=timing.future||hours>0?timing.at.toISOString():null;
  return {hours,forecastAt,manualPreparation:manual&&(hours===0||!timing.future)};
}

export function savedPreparation(plan,now=new Date()){
  if(plan?.status!=='planned')return {hours:null,forecastAt:null};
  const slot=localMealSlot(plan),at=localMealTime(plan);
  if(!plan.suggested&&slot===previousMealWindow(now).key){
    return {hours:0,forecastAt:mealWindow(at).key===slot?at:slot};
  }
  const forecastAt=plan.forecastAt&&Date.parse(at)>now?at:null;
  return {hours:plan.manualPreparation?plan.hours:null,forecastAt};
}

export function preparationDate(options,now){
  return new Date(options.previousAt||options.forecastAt||new Date(now).getTime()+(options.hours??0)*HOUR);
}

export function earlierMealUses(state,slot){
  const uses=new Map((state.plannedMealUses||[]).map(use=>[use.slot,use]));
  const plan=state.mealPlanning;
  if(plan?.kind==='single'){
    const target=localMealSlot(plan);
    uses.delete(target);
    if(plan.status==='planned'&&!plan.suggested&&plan.strength>0){
      const at=plan.forecastAt?localMealTime(plan):plan.createdAt;
      uses.set(target,{slot:target,at:at<target?target:at,used:plan.used,currentPlanId:plan.currentPlanId||null});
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
