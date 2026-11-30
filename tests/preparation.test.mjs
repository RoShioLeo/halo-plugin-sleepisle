import test from 'node:test';
import assert from 'node:assert/strict';
import {catalog,profile,MemoryStorage} from './helpers.mjs';
import {Store,initialState,validateState} from '../web/core/storage.js';
import {nextMealPreparation,preparationState,rebasePreparation} from '../web/core/preparation.js';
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
});
test('updating a bag rebases the remaining preparation instead of adding the same time twice',()=>{
  const state=setup(),options={hours:4.5,forecastAt:new Date(2026,10,30,12).toISOString()};
  state.mealPlanning=saveSingleMeal(catalog,state,selectSingleMeal(catalog,state,options,now()),options,now(),'future');
  rebasePreparation(state,new Date(2026,10,30,10));assert.equal(state.mealPlanning.hours,2);
  rebasePreparation(state,new Date(2026,10,30,13));assert.equal(state.mealPlanning.hours,0);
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
