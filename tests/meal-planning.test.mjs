import test from 'node:test';
import assert from 'node:assert/strict';
import {catalog,MemoryStorage} from './helpers.mjs';
import {mealSchedule,mealWindow,planMeals} from '../web/core/meal-planner.js';
import {Store,validateState} from '../web/core/storage.js';

const now=()=>new Date(2026,10,29,7,30);
const savedPlan=()=>({createdAt:now().toISOString(),recipeId:'auto',currentPlanId:null,avoidOtherRecipes:true,hours:0,times:mealSchedule(now())});

test('early planning uses each meal window once instead of recommending a second breakfast',()=>{
  const times=mealSchedule(now(),0,[8,13,19]);
  assert.deepEqual(times.map(t=>t.label),['早餐','午餐','晚餐']);
  assert.deepEqual(times.map(t=>t.hours),[0,5.5,11.5]);
  const skipped=mealSchedule(now(),0,[8,13,19],mealWindow(now()).key);
  assert.deepEqual(skipped.map(t=>t.label),['午餐','晚餐','早餐']);
  assert.deepEqual(skipped.map(t=>t.hours),[5.5,11.5,24.5]);
  const prepared=mealSchedule(now(),6,[8,13,19],mealWindow(now()).key);
  assert.deepEqual(prepared.map(t=>t.label),['午餐','晚餐','早餐']);
  assert.equal(prepared[0].hours,6);
});

test('midnight remains the prior dinner and game Sunday until the local 04:00 boundary',()=>{
  const monday=new Date(2026,10,30,2),times=mealSchedule(monday,0,[8,13,1]);
  assert.equal(times[0].label,'晚餐');assert.equal(times[0].sunday,true);
  assert.equal(times[1].label,'早餐');assert.equal(times[1].weekChanged,true);
  assert.notEqual(mealWindow(monday).key,mealWindow(new Date(2026,10,30,4)).key);
  const skipped=mealSchedule(monday,0,[8,13,1],mealWindow(monday).key);
  assert.equal(skipped[0].at,new Date(2026,10,30,8).toISOString());
  assert.equal(skipped[0].sunday,false);
});

test('external cooking changes the planning start without consuming stock and survives reload',async()=>{
  const memory=new MemoryStorage(),store=new Store(catalog,memory);
  let state=await store.mutate(0,s=>s.inventory={apple:50,milk:25});
  const original=structuredClone(state.inventory);
  state=await store.mutate(state.revision,s=>s.completedMeal=mealWindow(now()).key);
  assert.deepEqual(state.inventory,original);
  const reloaded=new Store(catalog,memory).load();
  assert.equal(reloaded.completedMeal,state.completedMeal);
  assert.equal(mealSchedule(now(),0,reloaded.settings.mealHours,reloaded.completedMeal)[0].label,'午餐');
  const tomorrow=new Date(2026,10,30,7);
  assert.equal(mealSchedule(tomorrow,0,reloaded.settings.mealHours,reloaded.completedMeal)[0].hours,0);
});

test('a saved plan restores the same choices and stays valid across unrelated changes',async()=>{
  const memory=new MemoryStorage(),store=new Store(catalog,memory);
  let state=await store.mutate(0,s=>{s.inventory={apple:50,milk:25};s.settings.basePot=15;});
  state=await store.mutate(state.revision,s=>s.mealPlanning=savedPlan());
  const result=s=>planMeals(catalog,{inventory:s.inventory,settings:s.settings,times:s.mealPlanning.times});
  const before=result(state),reloaded=new Store(catalog,memory).load();
  assert.deepEqual(reloaded.mealPlanning,state.mealPlanning);assert.deepEqual(result(reloaded),before);
  state=await store.mutate(state.revision,s=>s.settings.threshold=85);
  assert.deepEqual(state.mealPlanning,savedPlan());
  state=await store.mutate(state.revision,s=>s.inventory.apple--);
  assert.equal(state.mealPlanning,null);
});

test('expired or already completed plans cannot consume stock; undo restores the meal marker',async()=>{
  const store=new Store(catalog,new MemoryStorage());
  let state=await store.mutate(0,s=>{s.inventory={apple:50};s.settings.basePot=15;});
  const meal=planMeals(catalog,{inventory:state.inventory,settings:state.settings,times:mealSchedule(now())}).first;
  await assert.rejects(()=>store.confirmMeal(state.revision,meal,new Date(2026,10,29,13)),/餐次已过/);
  state=await store.confirmMeal(state.revision,meal,now());
  assert.equal(state.completedMeal,mealWindow(now()).key);
  const stock=structuredClone(state.inventory);
  await assert.rejects(()=>store.confirmMeal(state.revision,meal,now()),/本餐已/);
  assert.deepEqual(store.load().inventory,stock);
  state=await store.undoMeal(state.revision);assert.equal(state.completedMeal,null);assert.deepEqual(state.inventory,{apple:50});
});

test('invalid persisted schedule cannot be restored as an executable plan',()=>{
  const state=new Store(catalog,new MemoryStorage()).load();state.mealPlanning=savedPlan();
  state.mealPlanning.times[1].hours=0;
  assert.throws(()=>validateState(catalog,state),/规划的时间/);
  state.mealPlanning=savedPlan();state.mealPlanning.times[0].slot='invalid';
  assert.throws(()=>validateState(catalog,state),/餐次标记/);
});
test('upgrading preserves undo for receipts written before meal markers were introduced',async()=>{
  const memory=new MemoryStorage(),store=new Store(catalog,memory);
  let state=await store.mutate(0,s=>{s.inventory={apple:50};s.settings.basePot=15;});
  const meal=planMeals(catalog,{inventory:state.inventory,settings:state.settings,times:mealSchedule(now())}).first;
  state=await store.confirmMeal(state.revision,meal,now());
  const legacy=structuredClone(state),last=legacy.meals.at(-1),after=JSON.parse(last.after);
  delete after.completedMeal;last.after=JSON.stringify(after);delete last.before.completedMeal;delete legacy.completedMeal;
  memory.setItem(store.key,JSON.stringify(legacy));
  state=await store.undoMeal(state.revision);assert.deepEqual(state.inventory,{apple:50});assert.equal(state.completedMeal,null);
});
