import test from 'node:test';
import assert from 'node:assert/strict';
import {catalog,profile,MemoryStorage} from './helpers.mjs';
import {Store,initialState,validateState} from '../web/core/storage.js';
import {inventoryTime,nextMealPreparation,preparationState,preparationTiming,planningPreparation,rebasePreparation,savedPreparation} from '../web/core/preparation.js';
import {selectSingleMeal,saveSingleMeal,materializeSingleMeal,needsNewMeal} from '../web/core/single-meal.js';
import {currentForecast,projectedInventory} from '../web/core/week.js';

function setup(){
  const state=initialState(),member=profile('9');state.profiles=[member];state.currentTeam=[member.id];
  state.dishType='dessert';state.settings.basePot=15;return state;
}
const now=()=>new Date(2026,10,30,7,30);

test('prepare next meal skips the current meal and uses the saved meal hours',()=>{
  const next=nextMealPreparation(now());assert.equal(next.hours,4.5);assert.equal(next.label,'午餐');assert.equal(new Date(next.at).getHours(),12);
  const custom=nextMealPreparation(now(),[9,13,20]);assert.equal(custom.hours,5.5);assert.equal(new Date(custom.at).getHours(),13);
  const midnight=nextMealPreparation(new Date(2026,10,30,1,30),[8,12,1]);assert.equal(midnight.hours,6.5);assert.equal(midnight.label,'早餐');
  const rounded=nextMealPreparation(new Date(2026,10,30,7,18));assert.equal(rounded.hours,4.5);assert.equal(new Date(rounded.at).getHours(),12);
  const near=nextMealPreparation(new Date(2026,10,30,11,59));assert.equal(near.hours,.5);
});
test('zero hours uses the actual bag; preparation adds estimated supply before selecting a dish',()=>{
  const state=setup(),before=structuredClone(state),options={hours:12};
  assert.equal(selectSingleMeal(catalog,state),null);
  const future=selectSingleMeal(catalog,state,options,now());assert.ok(future.ok);assert.ok(future.usedQuantity>0);
  const projected=projectedInventory(state.inventory,currentForecast(catalog,state),12);
  for(const [id,n]of Object.entries(future.used))assert.ok(n<=(projected.inventory[id]||0));
  assert.deepEqual(state,before);
});
test('current and next meals use the same recorded bag as the start of their supply estimate',()=>{
  const state=setup(),recorded=new Date(2026,10,30,8),planningAt=new Date(2026,10,30,11);
  state.inventory={milk:1};
  state.inventoryRecordedAt=recorded.toISOString();
  const recipeId='WARM_MOOMOO_MILK';
  const current={recipeId,...planningPreparation(catalog,state,{},planningAt)};
  const next=nextMealPreparation(planningAt,state.settings.mealHours,new Set(),state);
  const future={recipeId,...planningPreparation(catalog,state,{forecastAt:next.at},planningAt)};
  assert.equal(current.hours,3);
  assert.equal(current.forecastAt,planningAt.toISOString());
  assert.equal(next.hours,4);
  assert.equal(future.hours,4);
  assert.ok(selectSingleMeal(catalog,state,current,planningAt).ok);
  assert.ok(selectSingleMeal(catalog,state,future,planningAt).ok);
  const actual={recipeId,...planningPreparation(catalog,state,{hours:0},planningAt)};
  const result=selectSingleMeal(catalog,state,actual,planningAt);
  assert.equal(result.ok,false);
  state.mealPlanning=saveSingleMeal(catalog,state,result,actual,planningAt,'actual');
  assert.equal(savedPreparation(validateState(catalog,state).mealPlanning,planningAt).hours,0);
  assert.deepEqual(state.inventory,{milk:1});
});
test('legacy cooking receipts give an estimate only until a recorded bag time is available',()=>{
  const state=setup(),planningAt=new Date(2026,10,30,11);
  assert.equal(preparationTiming(state,{},planningAt).hours,0);
  state.meals=[{time:new Date(2026,10,30,8).toISOString()},null,{time:'bad'},{time:new Date(2026,10,29,18).toISOString()}];
  assert.equal(inventoryTime(state),new Date(2026,10,30,8).getTime());
  assert.equal(preparationTiming(state,{},planningAt).hours,3);
  state.inventoryRecordedAt=new Date(2026,10,30,10,30).toISOString();
  assert.equal(preparationTiming(state,{},planningAt).hours,.5);
  state.inventoryRecordedAt=new Date(2026,9,30).toISOString();
  assert.equal(preparationTiming(state,{},planningAt).hours,168);
  state.inventoryRecordedAt=new Date(2026,10,30,12).toISOString();
  assert.equal(preparationTiming(state,{},planningAt).hours,0);
  assert.throws(()=>validateState(catalog,{...state,inventoryRecordedAt:'bad'}),/背包记录时间/);
});
test('fractional preparation hours survive validation and a predicted plan cannot consume actual stock',async()=>{
  const state=setup(),options={recipeId:'WARM_MOOMOO_MILK',hours:4.5,forecastAt:new Date(2026,10,30,12).toISOString()};
  const selected=selectSingleMeal(catalog,state,options,now());assert.ok(selected.ok);
  state.mealPlanning=saveSingleMeal(catalog,state,selected,options,now(),'future');
  assert.equal(validateState(catalog,state).mealPlanning.hours,4.5);
  const memory=new MemoryStorage();memory.setItem('test',JSON.stringify(state));const store=new Store(catalog,memory,'test');
  const preview=materializeSingleMeal(catalog,state);assert.ok(preview.ok);assert.equal(preview.projected,true);assert.equal(needsNewMeal(state,now()),false);
  await assert.rejects(()=>store.confirmMeal(0,preview,now()),/预测/);assert.deepEqual(store.load().inventory,{});
  const imported=await store.applyInventory(0,Object.entries(preview.used).map(([id,quantity])=>({id,quantity})),'collected');
  assert.equal(imported.mealPlanning.id,'future');const actual=materializeSingleMeal(catalog,imported);assert.ok(actual.ok);assert.equal(Boolean(actual.projected),false);
  const cooked=await store.confirmMeal(imported.revision,actual,now());assert.equal(cooked.mealPlanning.status,'cooked');assert.equal(cooked.meals.length,1);
  assert.equal(cooked.inventoryRecordedAt,now().toISOString());
  assert.equal(cooked.meals[0].time,cooked.inventoryRecordedAt);
});
test('updating a bag rebases the remaining preparation instead of adding the same time twice',()=>{
  const state=setup(),options={hours:4.5,forecastAt:new Date(2026,10,30,12).toISOString()};
  state.mealPlanning=saveSingleMeal(catalog,state,selectSingleMeal(catalog,state,options,now()),options,now(),'future');
  rebasePreparation(state,new Date(2026,10,30,10));assert.equal(state.mealPlanning.hours,2);
  rebasePreparation(state,new Date(2026,10,30,13));assert.equal(state.mealPlanning.hours,0);
});
test('confirming unchanged bag counts resets the estimate without moving the saved meal',async()=>{
  const state=setup(),recorded=new Date(2026,10,30,8),planningAt=new Date(2026,10,30,11);
  state.inventory={milk:1};state.inventoryRecordedAt=recorded.toISOString();
  const forecastAt=new Date(2026,10,30,12).toISOString();
  const options={recipeId:'WARM_MOOMOO_MILK',...planningPreparation(catalog,state,{forecastAt},planningAt)};
  const result=selectSingleMeal(catalog,state,options,planningAt);
  assert.ok(result.ok);
  state.mealPlanning=saveSingleMeal(catalog,state,result,options,planningAt,'upcoming');
  const storage=new MemoryStorage();storage.setItem('test',JSON.stringify(state));const store=new Store(catalog,storage,'test');
  const reviewedAt=new Date(2026,10,30,11,30),items=[{id:'milk',quantity:1}];
  const updated=await store.applyInventory(0,items,'confirm-same',{now:reviewedAt});
  assert.deepEqual(updated.inventory,state.inventory);
  assert.equal(store.load().inventoryRecordedAt,reviewedAt.toISOString());
  assert.equal(updated.mealPlanning.forecastAt,forecastAt);
  assert.equal(updated.mealPlanning.hours,.5);
  assert.equal(materializeSingleMeal(catalog,updated).ok,false);
  assert.deepEqual(await store.applyInventory(updated.revision,items,'confirm-same',{now:new Date(2026,10,30,11,45)}),updated);
});
test('next meal does not inherit the current one-time pot expansion or Sunday multiplier',()=>{
  const state=setup();state.settings.actualPot=100;state.settings.skillBonus=27;state.settings.sunday=true;
  const sunday=new Date(2026,10,29,22),next=nextMealPreparation(sunday);
  const future=preparationState(catalog,state,{hours:next.hours,forecastAt:next.at},sunday);
  assert.equal(future.settings.actualPot,null);assert.equal(future.settings.skillBonus,0);assert.equal(future.settings.sunday,false);
  assert.equal(state.settings.actualPot,100);assert.equal(state.settings.skillBonus,27);
});
test('invalid preparation duration or forecast timestamps cannot enter an archive',()=>{
  const state=setup(),options={hours:4.5},result=selectSingleMeal(catalog,state,options,now());state.mealPlanning=saveSingleMeal(catalog,state,result,options,now(),'future');
  for(const patch of [{hours:-1},{hours:NaN},{hours:169},{forecastAt:'bad'},{forecastAt:new Date(2026,10,29).toISOString()}])
    assert.throws(()=>validateState(catalog,{...state,mealPlanning:{...state.mealPlanning,...patch}}));
});
