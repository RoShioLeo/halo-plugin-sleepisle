import test from 'node:test';
import assert from 'node:assert/strict';
import {catalog,profile,MemoryStorage} from './helpers.mjs';
import {Catalog} from '../web/core/catalog.js';
import {initialState,Store,validateState} from '../web/core/storage.js';
import {selectSingleMeal,saveSingleMeal,materializeSingleMeal} from '../web/core/single-meal.js';
import {mealRecipeChoice} from '../web/core/meal-selection.js';
import {completedMealSlots,mealWindow} from '../web/core/meal-planner.js';
import {bestMeal,planMeal} from '../web/core/food.js';
import {selectWeekMeal} from '../web/core/week-meal.js';
import {evaluateWeekMenu} from '../web/core/week-menu.js';
import {bestMealScenario} from '../web/core/meal-strategy.js';

function setup(recipeId='auto'){
  const state=initialState(),options={recipeId};state.inventory={apple:40,milk:30,sausage:20,honey:15};state.settings.basePot=15;
  state.mealPlanning=saveSingleMeal(catalog,state,selectSingleMeal(catalog,state,options),options);
  const storage=new MemoryStorage();storage.setItem('test',JSON.stringify(state));return new Store(catalog,storage,'test');
}
test('automatic selections update their actual allocation with stock, pot, reservations and levels in the same save',async()=>{
  const store=setup();let state=store.load();assert.equal(mealRecipeChoice(state.mealPlanning),'auto');
  for(const change of [s=>s.settings.basePot=30,s=>s.inventory.tail=50,s=>s.minimum.tail=50,s=>s.settings.recipeLevels.FANCY_APPLE_CURRY=70]){
    const oldId=state.mealPlanning.id;state=await store.mutate(state.revision,change);
    const expected=selectSingleMeal(catalog,state,{recipeId:'auto'});
    assert.equal(state.mealPlanning.recipeId,expected.recipe.id);assert.deepEqual(state.mealPlanning.used,expected.used);
    assert.notEqual(state.mealPlanning.id,oldId);assert.equal(state.mealPlanning.selectionMode,'auto');
  }
  assert.equal(mealRecipeChoice(store.load().mealPlanning),'auto');
});
test('manual and legacy selections stay fixed; unrelated settings do not rerun automatic selection',async()=>{
  const manual=setup('FANCY_APPLE_CURRY'),before=manual.load().mealPlanning;
  const changed=await manual.mutate(0,s=>{s.inventory.tail=100;s.settings.basePot=40;});assert.deepEqual(changed.mealPlanning,before);
  const legacy=structuredClone(changed);delete legacy.mealPlanning.selectionMode;assert.equal(mealRecipeChoice(validateState(catalog,legacy).mealPlanning),'FANCY_APPLE_CURRY');
  const auto=setup(),original=auto.load().mealPlanning;
  const same=await auto.mutate(0,s=>{s.settings.threshold=70;s.settings.teamMode='berries';s.profiles.push(profile('9'));s.settings.goPlusLevel=20;s.settings.energyMultiplier=2;s.settings.collectionHours=4;});
  assert.deepEqual(same.mealPlanning,original);
});
test('completed meals remain snapshots with their concrete recipe selected',async()=>{
  const store=setup(),cooked=await store.confirmMeal(0,materializeSingleMeal(catalog,store.load()));
  assert.equal(cooked.mealPlanning.status,'cooked');assert.equal(mealRecipeChoice(cooked.mealPlanning),cooked.mealPlanning.recipeId);
  const after=await store.mutate(cooked.revision,s=>s.settings.basePot=40);assert.deepEqual(after.mealPlanning,cooked.mealPlanning);
});
test('prediction recalculates from the latest team and never writes predicted ingredients to the bag',async()=>{
  const store=setup();let state=await store.mutate(0,s=>{s.profiles=[profile('9')];s.currentTeam=s.profiles.map(p=>p.id);});
  const options={recipeId:'auto',hours:12},result=selectSingleMeal(catalog,state,options);
  state=await store.mutate(state.revision,s=>s.mealPlanning=saveSingleMeal(catalog,s,result,options));const bag={...state.inventory},at=state.mealPlanning.forecastAt;
  state=await store.mutate(state.revision,s=>s.settings.goPlusEnabled=true);
  assert.equal(state.mealPlanning.selectionMode,'auto');assert.equal(state.mealPlanning.forecastAt,at);assert.deepEqual(state.inventory,bag);
  const id=state.mealPlanning.id;state=await store.mutate(state.revision,s=>s.profiles[0].level=60);assert.notEqual(state.mealPlanning.id,id);
  await assert.rejects(()=>store.confirmMeal(state.revision,{...materializeSingleMeal(catalog,state),projected:true}),/预测/);
});
test('selection modes survive validation and malformed modes are rejected',()=>{
  const state=setup().load();assert.equal(validateState(catalog,state).mealPlanning.selectionMode,'auto');
  for(const selectionMode of [null,true,'anything'])assert.throws(()=>validateState(catalog,{...state,mealPlanning:{...state.mealPlanning,selectionMode}}),/模式/);
});

const tea='EMBER_GINGER_TEA',juice='STALWART_VEGETABLE_JUICE';
function dessertWeek(at,{ginger=8,daily=4,level=5,completed=new Set()}={}){
  const config={inventory:{apple:7,tomato:9,ginger},settings:{basePot:16},plans:[],minimum:{},recipeLevels:{[tea]:level}};
  const timing={now:at,at,hours:0,supply:{ginger:daily},completed};
  const first=selectWeekMeal(catalog,config,'dessert',timing,{mode:'energy',targetId:null,counts:{}});
  return {first,config};
}
test('weekly energy holds apples and ginger when making ginger tea later beats consuming them now',()=>{
  const noon=new Date(2026,11,6,12);
  const {first,config}=dessertWeek(noon);
  const immediate=bestMeal(catalog,config,'dessert')[0];
  assert.equal(immediate.recipe.id,juice);
  assert.deepEqual(first.used,{tomato:9});
  assert.deepEqual(config.inventory,{apple:7,tomato:9,ginger:8});
  const brewed=planMeal(catalog,{...config,inventory:{...first.remaining,ginger:9},recipeId:tea,recipeLevel:5});
  assert.ok(brewed.ok&&first.strength+brewed.strength>immediate.strength+9*catalog.ingredients.get('ginger').energy);
  assert.equal(dessertWeek(noon,{level:1}).first.recipe.id,juice,'keep the immediate dish if holding lowers weekly energy');
});

test('a recipe can be worth saving for several days, but a recorded or next-week slot cannot justify a hold',()=>{
  const thursday=new Date(2026,11,3,8),dinner=new Date(2026,11,6,18);
  const receipt={slot:mealWindow(dinner).key,recipeId:tea};
  const waiting={ginger:2,daily:2.1,level:10};
  assert.equal(dessertWeek(thursday,waiting).first.remaining.apple,7);
  assert.equal(dessertWeek(thursday,{...waiting,completed:completedMealSlots({meals:[receipt]})}).first.recipe.id,juice);
  assert.equal(dessertWeek(dinner,{level:70}).first.recipe.id,juice);
});

test('recipe training uses confirmed cooks from this week and can focus on an individual dish',()=>{
  const now=new Date(2026,11,6,12),state=initialState();
  state.dishType='dessert';state.inventory={milk:8,honey:9};state.settings.basePot=9;state.settings.mealStrategy='even';
  const first=selectSingleMeal(catalog,state,{recipeId:'auto'},now).recipe.id;
  state.meals=[{slot:mealWindow(new Date(2026,10,29,8)).key,recipeId:first}];
  assert.equal(selectSingleMeal(catalog,state,{recipeId:'auto'},now).recipe.id,first);
  state.meals=[{slot:mealWindow(new Date(2026,11,6,8)).key,recipeId:first}];
  const second=selectSingleMeal(catalog,state,{recipeId:'auto'},now).recipe.id;
  assert.notEqual(second,first);
  state.settings.mealStrategy='target';state.settings.mealTargetId=first;
  assert.equal(selectSingleMeal(catalog,state,{recipeId:'auto'},now).recipe.id,first);
  assert.equal(selectSingleMeal(catalog,state,{recipeId:second},now).recipe.id,second);
});

test('Sunday preference is small and balanced training preserves the weekly energy floor',()=>{
  const scenario=(id,energy,sundayEnergy,practice,targetExperience)=>({first:{recipe:{id},strength:energy,usedQuantity:10},energy,sundayEnergy,practice,targetExperience});
  const choices=[scenario('energy',1000,0,1,0),scenario('sunday',980,980,3,0),scenario('training',899,899,10,500)];
  assert.equal(bestMealScenario([...choices],{mode:'energy'}).first.recipe.id,'sunday');
  assert.equal(bestMealScenario([...choices],{mode:'balanced',targetId:tea}).first.recipe.id,'sunday');
  assert.equal(bestMealScenario([...choices],{mode:'target',targetId:tea}).first.recipe.id,'training');
  const low=m=>m.recipe.id==='training';
  assert.equal(bestMealScenario(choices,{mode:'balanced'},low).first.recipe.id,'sunday');
  assert.equal(bestMealScenario(choices,{mode:'even'},low).first.recipe.id,'training');
  choices[2]=scenario('training',900,900,1,0);
  assert.equal(bestMealScenario(choices,{mode:'balanced'},low).first.recipe.id,'training');
});

test('balanced cooking protects its next target when delivery falls one ingredient short',()=>{
  const at=new Date(2026,11,4,8),targetId='MOOMOO_CAPRESE_SALAD';
  const config={settings:{basePot:36},inventory:{milk:28,tomato:10,oil:8,sausage:22,apple:13},
    plans:[],minimum:{},recipeLevels:{[targetId]:39,SNOW_CLOAK_CAESAR_SALAD:51,BEAN_HAM_SALAD:70}};
  const timing={now:at,at,hours:0,supply:{milk:48,tomato:48,oil:30,sausage:6},completed:new Set()};
  const first=selectWeekMeal(catalog,config,'salad',timing,{mode:'balanced',targetId,counts:{}});
  assert.ok(first.ok);
  assert.equal(first.usedQuantity,36);
  const bag={...first.remaining,milk:first.remaining.milk+7,tomato:first.remaining.tomato+9,oil:first.remaining.oil+4};
  assert.ok(planMeal(catalog,{...config,inventory:bag,recipeId:targetId}).ok);
});

test('target training can save the main ingredients and valuable filler for a larger pot',()=>{
  const at=new Date(2026,11,5,18),config={settings:{basePot:16},inventory:{apple:7,ginger:9,milk:3,tomato:4,cacao:25},
    minimum:{milk:2},plans:[],recipeLevels:{[tea]:18}};
  const result=selectWeekMeal(catalog,config,'dessert',{now:at,at,hours:0,supply:{},completed:new Set()},
    {mode:'target',targetId:tea,counts:{}});
  assert.deepEqual(result.used,{milk:1});
  assert.equal(result.remaining.milk,2);
  const next=planMeal(catalog,{...config,settings:{basePot:16,sunday:true},inventory:result.remaining,recipeId:tea,recipeLevel:18});
  assert.ok(next.ok&&next.usedQuantity===32);
});

function marginRecipe(id,ingredients,bonus=0){
  const mainIngredients=Object.entries(ingredients).map(([id,quantity])=>({id,quantity}));
  return {id,name:id,type:'curry',bonus,quantity:mainIngredients.reduce((total,item)=>total+item.quantity,0),ingredients:mainIngredients};
}

test('every strategy saves a rounded-up 20% margin on each future ingredient before using filler',()=>{
  const current=marginRecipe('FIRST',{apple:1,herb:1},20);
  const future=marginRecipe('FUTURE',{herb:8,tomato:7},250);
  const fixture=new Catalog({...catalog.data,recipes:[current,future]});
  const at=new Date(2026,11,6,12);
  const config={inventory:{apple:1,herb:4,tomato:4,soy:25},settings:{basePot:16,actualPot:8},plans:[],minimum:{},recipeLevels:{}};
  // The last meal of the week is six hours away, bringing exactly eight herbs and seven tomatoes.
  const timing={now:at,at,hours:0,supply:{herb:32,tomato:28},completed:new Set()};
  const result=selectWeekMeal(fixture,config,'curry',timing,{mode:'energy',targetId:null,counts:{}},current.id);
  assert.deepEqual(result.base,{apple:1,herb:1});
  assert.deepEqual(result.extra,{herb:1,tomato:2,soy:3});
  assert.deepEqual(result.remaining,{apple:0,herb:2,tomato:2,soy:22});
  for(const mode of ['balanced','even','target']){
    const meal=selectWeekMeal(fixture,config,'curry',timing,{mode,targetId:mode==='target'?future.id:null,counts:{}});
    assert.ok(meal.ok);
    assert.ok(meal.remaining.herb>=2&&meal.remaining.tomato>=2);
  }
  assert.deepEqual(config.inventory,{apple:1,herb:4,tomato:4,soy:25});
});

test('filler leaves enough for a later meal even when the intervening recipe does not use its ingredient',()=>{
  const current=marginRecipe('FIRST',{apple:1});
  const intervening=marginRecipe('MID',{milk:1});
  const future=marginRecipe('FUTURE',{ginger:9});
  const fixture=new Catalog({...catalog.data,recipes:[current,intervening,future]});
  const config={inventory:{apple:1,ginger:8,soy:24},settings:{basePot:12},plans:[],minimum:{ginger:2},recipeLevels:{}};
  const slots=[{}, {ginger:4,milk:1}, {ginger:3}].map(additions=>({
    settings:config.settings,plans:config.plans,currentPlanId:null,sunday:false,additions
  }));
  const result=evaluateWeekMenu(fixture,config,slots,[current,intervening,future],{ginger:2},{mode:'energy',targetId:null,counts:{}});
  // 9 for the future dish + 2 as its margin + 2 manually reserved − 7 incoming.
  assert.equal(result.first.remaining.ginger,6);
  assert.equal(result.first.extra.ginger,2);
  assert.equal(result.first.usedQuantity,12);
});

test('the current dish can use its main ingredients even when a future margin cannot be met',()=>{
  const current=marginRecipe('FIRST',{herb:1,apple:1});
  const future=marginRecipe('FUTURE',{herb:8,tomato:7},250);
  const fixture=new Catalog({...catalog.data,recipes:[current,future]});
  const at=new Date(2026,11,6,12);
  const config={inventory:{apple:2,herb:2,tomato:4,soy:25},settings:{basePot:16,actualPot:8},plans:[{id:'current',recipeId:current.id,servings:2}],currentPlanId:'current',minimum:{},recipeLevels:{}};
  const timing={now:at,at,hours:0,supply:{herb:32,tomato:28},completed:new Set()};
  const meal=selectWeekMeal(fixture,config,'curry',timing,{mode:'energy',targetId:null,counts:{}},current.id);
  assert.ok(meal.ok);
  assert.deepEqual(meal.base,{herb:1,apple:1});
  assert.equal(meal.currentPlanId,'current');
  assert.equal(meal.reserve.target.herb,1,'only the selected serving is released');
  assert.equal(meal.extra.herb,undefined);
  assert.equal(meal.remaining.herb,1);
  assert.equal(config.plans[0].servings,2,'a preview never consumes a reservation');
});
