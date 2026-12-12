import {planMeal,potCapacity,recipeEnergy,reserveInventory,mixedRecipe,getRecipe} from './food.js';

// Meal windows follow local time. The game day changes at 04:00.
export function mealWindow(now=new Date()) {
  const at=new Date(now),hour=at.getHours(),index=hour>=4&&hour<12?0:hour>=12&&hour<18?1:2;
  if(!Number.isFinite(at.getTime()))throw new Error('餐次时间无效');
  const start=new Date(at);if(hour<4)start.setDate(start.getDate()-1);
  start.setHours([4,12,18][index],0,0,0);
  const end=new Date(start);if(index===2)end.setDate(end.getDate()+1);end.setHours([12,18,4][index],0,0,0);
  return {index,label:['早餐','午餐','晚餐'][index],key:start.toISOString(),start,end,sunday:start.getDay()===0};
}
export function validMealHours(hours) {
  return Array.isArray(hours)&&hours.length===3&&hours.every(Number.isInteger)&&hours[0]>=4&&hours[0]<12&&hours[1]>=12&&hours[1]<18&&(hours[2]>=18&&hours[2]<24||hours[2]>=0&&hours[2]<4);
}
export function previousMealWindow(now=new Date()){
  return mealWindow(mealWindow(now).start.getTime()-1);
}
export function mealTimeInWindow(window,hour,minute=0){
  const at=new Date(window.start);
  if(window.index===2&&hour<4)at.setDate(at.getDate()+1);
  at.setHours(hour,minute,0,0);
  return at;
}
export function nextMealTime(window,hours) {
  const next=mealWindow(window.end);
  return mealTimeInWindow(next,hours[next.index]);
}
// Keep the game date and meal when a phone changes zones. Actual inventory/confirmation
// timestamps stay absolute. Older archives have no offset and retain their original key.
export function localMealSlot(record){
  const slot=record?.slot,offset=record?.slotOffset;
  if(!Number.isInteger(offset)||Math.abs(offset)>840||!Number.isFinite(Date.parse(slot)))return slot;
  const at=new Date(slot);
  if(at.getTimezoneOffset()===offset)return slot;
  const wall=new Date(at.getTime()-offset*60000);
  return new Date(wall.getUTCFullYear(),wall.getUTCMonth(),wall.getUTCDate(),wall.getUTCHours(),wall.getUTCMinutes()).toISOString();
}
export function localMealTime(plan){
  const at=plan.previousAt||plan.forecastAt||plan.createdAt;
  const slot=localMealSlot(plan);
  return slot===plan.slot?at:new Date(Date.parse(at)+(Date.parse(slot)-Date.parse(plan.slot))).toISOString();
}
export function completedMealSlots(state) {
  const receipts=state.meals||[],latest=state.completedMeal;
  const completed=new Set(receipts.map(localMealSlot).filter(Boolean));
  if(latest&&!receipts.some(meal=>meal?.slot===latest)){
    const plan=state.mealPlanning;
    completed.add(plan?.status==='cooked'&&plan.slot===latest?localMealSlot(plan):latest);
  }
  return completed;
}
export function firstUncookedWindow(at,completed){
  let window=mealWindow(at);
  while(completed.has(window.key))window=mealWindow(window.end);
  return window;
}
export function mealSchedule(now=new Date(),firstHours=0,hours=[8,12,18],completedMeal=null) {
  if(!Number.isFinite(firstHours)||firstHours<0||firstHours>168)throw new Error('备料时间应为 0–168 小时');
  if(!validMealHours(hours))throw new Error('用餐时间应分别在早餐 04–11 点、午餐 12–17 点、晚餐 18–03 点内');
  const start=new Date(now);let first=new Date(start.getTime()+firstHours*3600000);
  if(mealWindow(first).key===completedMeal)first=nextMealTime(mealWindow(first),hours);
  const dates=[first];while(dates.length<3)dates.push(nextMealTime(mealWindow(dates.at(-1)),hours));
  const week=d=>{const w=new Date(d);w.setHours(w.getHours()-4);w.setDate(w.getDate()-((w.getDay()+6)%7));return w.toLocaleDateString('sv-SE');};
  return dates.map(at=>{const slot=mealWindow(at);return {hours:(at-start)/3600000,at:at.toISOString(),slot:slot.key,label:slot.label,sunday:slot.sunday,weekChanged:week(at)!==week(start)};});
}
const subtract=(plans,id)=>plans.flatMap(p=>p.id===id?(p.servings>1?[{...p,servings:p.servings-1}]:[]):[{...p}]);
function add(stock,gain){for(const [id,n]of Object.entries(gain))stock[id]=(stock[id]||0)+n;return stock;}
function gainsAt(supply,times){
  let previous={};
  return times.map(t=>{const now=Object.fromEntries(Object.entries(supply).map(([id,n])=>[id,Math.max(0,Math.floor(n*t.hours/24+1e-9))]));const delta=Object.fromEntries(Object.entries(now).map(([id,n])=>[id,n-(previous[id]||0)]));previous=now;return delta;});
}
function capacitySettings(settings,time,index){return index===0?{...settings}:{...settings,actualPot:null,skillBonus:0,eventPotBonus:0,sunday:Boolean(time.sunday)};}
export function planMeals(catalog,{inventory={},supply={},settings={},type='curry',plans=[],minimum={},recipeId='auto',currentPlanId=null,avoidOtherRecipes=true,times=[{hours:0},{hours:6},{hours:12}],targetId=null,maxEvaluations=120}={}) {
  if(!times.length||times.length>3||times.some((t,i)=>!Number.isFinite(t.hours)||t.hours<0||(i&&t.hours<=times[i-1].hours)))throw new Error('规划时间需要递增，最多三餐');
  for(const [id,n]of Object.entries(supply))if(!catalog.ingredients.has(id)||!Number.isFinite(n)||n<0)throw new Error('队伍食材供给无效');
  const scheduled=times.map((time,i)=>({time,settings:capacitySettings(settings,time,i)})),gains=gainsAt(supply,times),area=1+(Number(settings.areaBonus)||0)/100;
  const recipes=[mixedRecipe(type),...[...catalog.recipes.values()].filter(r=>r.type===type)];
  const fixed=currentPlanId?plans.find(p=>p.id===currentPlanId)?.recipeId:recipeId;
  if(currentPlanId&&!plans.some(p=>p.id===currentPlanId))throw new Error('预留计划不存在');
  if(fixed&&fixed!=='auto'&&getRecipe(catalog,fixed)?.type!==type)throw new Error('本餐料理不属于当前料理类型');
  const options=(remaining,index)=>{
    const list=index===0&&fixed&&fixed!=='auto'?[getRecipe(catalog,fixed)]:recipes;
    const pot=potCapacity(scheduled[index].settings).total;
    return list.filter(r=>r&&r.quantity<=pot).map(r=>({recipe:r,planId:index===0&&currentPlanId?currentPlanId:remaining.find(p=>p.recipeId===r.id)?.id||null}));
  };
  const make=(stock,remaining,index,choice,extra={})=>planMeal(catalog,{inventory:stock,settings:scheduled[index].settings,plans:remaining,minimum,currentPlanId:choice.planId,recipeId:choice.recipe.id,recipeLevel:settings.recipeLevels?.[choice.recipe.id]||1,avoidOtherRecipes,...extra});
  // Enumerate main-course sequences before deciding which extras are safe to spend now.
  // An optimistic filler bound orders the expensive constrained evaluations.
  const candidates=[];let explored=0,mainSearchComplete=true;
  function walk(index,stock,remaining,route,mainEnergy,targetMeals){
    if(++explored>50000){mainSearchComplete=false;return;}
    if(index===times.length){
      let slots=route.reduce((sum,m)=>sum+m.capacity.total-m.recipe.quantity,0),filler=0;
      const reserve=reserveInventory(catalog,stock,remaining,minimum);
      for(const ing of [...catalog.ingredients.values()].sort((a,b)=>b.energy-a.energy)){const n=Math.max(0,Math.min(slots,(stock[ing.id]||0)-(reserve.protected[ing.id]||0)));filler+=n*ing.energy;slots-=n;}
      candidates.push({route,upper:mainEnergy+filler*area+times.length,targetMeals});return;
    }
    const available=add({...stock},gains[index]);
    for(const choice of options(remaining,index)){
      const meal=make(available,remaining,index,choice,{extraLimit:0,avoidOtherRecipes:false});
      if(meal.ok)walk(index+1,meal.remaining,subtract(remaining,meal.currentPlanId),[...route,meal],mainEnergy+meal.strength,targetMeals+Number(meal.recipe.id===targetId));
      if(!mainSearchComplete)return;
    }
  }
  walk(0,{...inventory},plans,[],0,0);
  const compare=(a,b)=>(targetId?b.targetMeals-a.targetMeals:0)||b.energy-a.energy||b.meals[0].strength-a.meals[0].strength||Number(a.meals[0].recipe.mixed)-Number(b.meals[0].recipe.mixed);
  // Keep a sequential, fully-filled baseline so a bounded search cannot return a worse plan.
  function greedy(){
    let stock={...inventory},remaining=plans,meals=[];
    for(let i=0;i<times.length;i++){
      stock=add({...stock},gains[i]);const choices=options(remaining,i).map(c=>make(stock,remaining,i,c)).filter(m=>m.ok).sort((a,b)=>(targetId?Number(b.recipe.id===targetId)-Number(a.recipe.id===targetId):0)||b.strength-a.strength);
      const meal=choices[0];if(!meal)return null;
      meals.push(meal);stock=meal.remaining;remaining=subtract(remaining,meal.currentPlanId);
    }
    return {meals,energy:meals.reduce((s,m)=>s+m.strength,0),targetMeals:meals.filter(m=>m.recipe.id===targetId).length};
  }
  const baseline=greedy();let best=baseline,evaluated=0;
  candidates.sort((a,b)=>(targetId?b.targetMeals-a.targetMeals:0)||b.upper-a.upper);
  for(const candidate of candidates){
    if(best&&(!targetId||candidate.targetMeals<=best.targetMeals)&&candidate.upper<=best.energy+1e-7)continue;
    if(evaluated++>=maxEvaluations)break;
    let stock={...inventory},remaining=plans,meals=[],valid=true;
    for(let i=0;i<times.length;i++){
      stock=add({...stock},gains[i]);const assigned=candidate.route[i],choice={recipe:assigned.recipe,planId:assigned.currentPlanId};
      const main=make(stock,remaining,i,choice,{extraLimit:0,avoidOtherRecipes:false});if(!main.ok){valid=false;break;}
      const after=subtract(remaining,main.currentPlanId),extraCaps={};
      for(const id of catalog.ingredients.keys()){
        let balance=main.remaining[id]||0,cap=Math.max(0,balance-(reserveInventory(catalog,main.remaining,after,minimum).protected[id]||0)),futurePlans=after;
        for(let j=i+1;j<times.length;j++){
          balance+=(gains[j][id]||0)-(candidate.route[j].base[id]||0);futurePlans=subtract(futurePlans,candidate.route[j].currentPlanId);
          const target=reserveInventory(catalog,{[id]:Math.max(0,balance)},futurePlans,minimum).protected[id]||0;
          cap=Math.min(cap,Math.max(0,balance-target));
        }
        extraCaps[id]=Math.floor(cap+1e-7);
      }
      const meal=make(stock,remaining,i,choice,{extraCaps});if(!meal.ok){valid=false;break;}
      meals.push(meal);stock=meal.remaining;remaining=after;
    }
    if(valid){const result={meals,energy:meals.reduce((s,m)=>s+m.strength,0),targetMeals:meals.filter(m=>m.recipe.id===targetId).length};if(!best||compare(result,best)<0)best=result;}
  }
  if(!best){
    const desired=fixed&&fixed!=='auto'?getRecipe(catalog,fixed):null,available=add({...inventory},gains[0]);
    const missing=desired?Object.fromEntries(desired.ingredients.map(x=>[x.id,Math.max(0,x.quantity-(available[x.id]||0))]).filter(([,n])=>n>0)):{};
    const first=desired?make(available,plans,0,{recipe:desired,planId:currentPlanId}):null;
    let wait=0;for(const [id,n]of Object.entries(missing)){if(!(supply[id]>0)){wait=null;break;}wait=Math.max(wait,n/supply[id]*24);}
    return {ok:false,issues:first?.issues||['本餐没有可执行方案'],missing,waitHours:wait==null?null:Math.ceil(wait),times};
  }
  const meals=best.meals.map((meal,i)=>({...meal,time:times[i],incoming:gains[i],projected:times[i].hours>0,forecastHours:times[i].hours}));
  const held=Object.fromEntries(Object.entries(baseline?.meals[0].extra||{}).map(([id,n])=>[id,Math.max(0,n-(meals[0].extra[id]||0))]).filter(([,n])=>n>0));
  const reserveMissing=reserveInventory(catalog,inventory,plans,minimum).missing;
  let reserveHours=0;for(const [id,n]of Object.entries(reserveMissing)){if(!(supply[id]>0)){reserveHours=null;break;}reserveHours=Math.max(reserveHours,n/supply[id]*24);}
  return {ok:true,meals,first:meals[0],energy:best.energy,baselineEnergy:baseline?.energy??null,improvement:baseline?best.energy-baseline.energy:null,held,targetMeals:best.targetMeals,
    reserveReadiness:{missing:reserveMissing,hours:reserveHours==null?null:Math.ceil(reserveHours)},
    searchComplete:mainSearchComplete&&evaluated<=maxEvaluations&&meals.every(m=>m.searchComplete),evaluated:Math.min(evaluated,maxEvaluations),times,
    method:'three-meal-lookahead',forecast:true};
}
