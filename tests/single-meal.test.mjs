import test from 'node:test';
import assert from 'node:assert/strict';
import {catalog,profile,MemoryStorage,close} from './helpers.mjs';
import {initialState,Store,validateState,canUndoMeal} from '../web/core/storage.js';
import {selectSingleMeal,saveSingleMeal,materializeSingleMeal,needsNewMeal,nextMealSlot} from '../web/core/single-meal.js';
import {production} from '../web/core/math.js';
import {mealWindow} from '../web/core/meal-planner.js';

const morning=new Date(2026,10,30,8);
function setup(options={}){
  const state=initialState();state.inventory={apple:40,milk:30,sausage:20,honey:15};state.settings.basePot=15;
  const result=selectSingleMeal(catalog,state,options);state.mealPlanning=saveSingleMeal(catalog,state,result,options,morning,'fixed-meal');
  return state;
}
function savedStore(state){const storage=new MemoryStorage();storage.setItem('test',JSON.stringify(state));return new Store(catalog,storage,'test');}

test('a single meal uses actual stock only, fixes its allocation and survives all unrelated edits',async()=>{
  const before=setup(),store=savedStore(before),used=structuredClone(before.mealPlanning.used);
  const after=await store.mutate(0,s=>{s.inventory.tail=200;s.inventory.apple=100;s.settings.recipeLevels[s.mealPlanning.recipeId]=40;s.settings.threshold=75;s.settings.basePot=100;s.mealPlanning.hours=24;s.favorites=['oran'];});
  assert.deepEqual(after.mealPlanning.used,used);assert.equal(after.mealPlanning.id,'fixed-meal');
  const meal=materializeSingleMeal(catalog,after);assert.ok(meal.ok);assert.deepEqual(meal.used,used);assert.equal(meal.used.tail,undefined);
  assert.equal(meal.recipeLevel,40);assert.deepEqual(savedStore(after).load().mealPlanning,after.mealPlanning);
  const noStock=initialState();noStock.settings.basePot=100;
  assert.equal(selectSingleMeal(catalog,noStock,{hours:168,supply:{apple:999}}),null);
});
test('a reduced bag reports the fixed shortage rather than silently changing dish or filler',async()=>{
  const before=setup(),id=Object.keys(before.mealPlanning.used)[0],store=savedStore(before);
  const after=await store.applyInventory(0,[{id,quantity:0}],'update');
  const meal=materializeSingleMeal(catalog,after);assert.equal(meal.ok,false);assert.equal(meal.recipe.id,before.mealPlanning.recipeId);assert.deepEqual(meal.used,before.mealPlanning.used);
  await assert.rejects(()=>store.confirmMeal(after.revision,meal),/不可执行/);assert.equal(store.load().inventory[id],0);
});
test('only an explicit adjustment uses new filler and a selected missing recipe stays selected',()=>{
  const state=setup({recipeId:'FANCY_APPLE_CURRY'}),fixed=materializeSingleMeal(catalog,state);
  state.settings.basePot=30;state.inventory.tail=30;
  assert.deepEqual(materializeSingleMeal(catalog,state).used,fixed.used);
  const adjusted=selectSingleMeal(catalog,state,{recipeId:state.mealPlanning.recipeId});assert.ok(adjusted.usedQuantity>fixed.usedQuantity);
  state.inventory.apple=0;const missing=selectSingleMeal(catalog,state,{recipeId:'FANCY_APPLE_CURRY'});
  state.mealPlanning=saveSingleMeal(catalog,state,missing,{},morning,'missing');
  assert.equal(materializeSingleMeal(catalog,state).ok,false);state.inventory.apple=20;
  assert.equal(materializeSingleMeal(catalog,state).ok,true);assert.equal(state.mealPlanning.recipeId,'FANCY_APPLE_CURRY');
});
test('clock changes never expire a selected actual-stock meal; a new bag can start the next cycle',async()=>{
  const state=setup(),store=savedStore(state),noon=new Date(2026,10,30,13);
  assert.equal(needsNewMeal(state,morning),false);assert.equal(needsNewMeal(state,noon),true);
  const cooked=await store.confirmMeal(0,materializeSingleMeal(catalog,state),noon);
  assert.equal(cooked.mealPlanning.status,'cooked');assert.equal(needsNewMeal(cooked,morning),true);
  assert.equal(cooked.completedMeal,mealWindow(morning).key);
  const checked=setup();checked.completedMeal=mealWindow(morning).key;
  assert.equal(nextMealSlot(checked,morning),mealWindow(new Date(2026,10,30,12)).key);
});
test('cooking is idempotent, freezes the cooked summary, and undo preserves a newly upgraded level',async()=>{
  const state=setup({recipeId:'FANCY_APPLE_CURRY'});state.settings.skillBonus=7;
  const store=savedStore(state),original=materializeSingleMeal(catalog,state);
  const cooked=await store.confirmMeal(0,original,morning);assert.ok(canUndoMeal(cooked));assert.equal(cooked.settings.skillBonus,0);
  const repeated=await store.confirmMeal(cooked.revision,original,morning);assert.deepEqual(repeated,cooked);
  const upgraded=await store.mutate(cooked.revision,s=>s.settings.recipeLevels.FANCY_APPLE_CURRY=41);
  const summary=materializeSingleMeal(catalog,upgraded);assert.equal(summary.strength,original.strength);assert.equal(summary.recipeLevel,original.recipeLevel);assert.ok(canUndoMeal(upgraded));
  const undone=await store.undoMeal(upgraded.revision);assert.deepEqual(undone.inventory,state.inventory);assert.deepEqual(undone.mealPlanning,state.mealPlanning);assert.equal(undone.settings.recipeLevels.FANCY_APPLE_CURRY,41);
});
test('consuming the last reserved serving can be undone; a newer bag disables stale undo',async()=>{
  const state=setup({recipeId:'FANCY_APPLE_CURRY'});state.plans=[{id:'reserve',recipeId:'FANCY_APPLE_CURRY',servings:1}];
  const options={recipeId:'auto',currentPlanId:'reserve'},result=selectSingleMeal(catalog,state,options);state.mealPlanning=saveSingleMeal(catalog,state,result,options,morning,'reserved');
  const store=savedStore(state),cooked=await store.confirmMeal(0,materializeSingleMeal(catalog,state),morning);
  assert.equal(cooked.plans.length,0);assert.ok(canUndoMeal(cooked));
  const changed=await store.applyInventory(cooked.revision,[{id:'milk',quantity:99}]);assert.equal(canUndoMeal(changed),false);
  await assert.rejects(()=>store.undoMeal(changed.revision),/不能用旧记录/);assert.equal(store.load().inventory.milk,99);
});
test('archive validation rejects malformed single meals without replacing the bag',()=>{
  const state=setup();assert.deepEqual(validateState(catalog,state).mealPlanning,state.mealPlanning);
  for(const patch of [{used:{alien:4}},{slot:'bad'},{status:'random'},{recipeLevel:71},{used:{apple:-1}},{recipeId:'auto'},{hours:169}])assert.throws(()=>validateState(catalog,{...state,mealPlanning:{...state.mealPlanning,...patch}}));
});
test('recipe type changes release a planned selection, but reserve or team changes do not erase it',async()=>{
  const state=setup(),store=savedStore(state);
  const same=await store.mutate(0,s=>{s.minimum.milk=10;s.currentTeam=[];});assert.equal(same.mealPlanning.id,'fixed-meal');
  const changed=await store.mutate(same.revision,s=>s.dishType='dessert');assert.equal(changed.mealPlanning,null);
});
test('sleep recovery natures affect actual ingredient output against the same neutral baseline',()=>{
  const p=profile('9',{carry:200,subskills:['Inventory Up S','Inventory Up M','Inventory Up L','Skill Level Up S','Skill Level Up M']}),neutral=production(catalog,p),hasty=production(catalog,{...p,nature:'Hasty'});
  assert.equal(neutral.wakingEnergy,100);assert.equal(hasty.wakingEnergy,88);close(assert,neutral.energyMultiplier,1.8);
  assert.ok(hasty.energyMultiplier<neutral.energyMultiplier);assert.ok(hasty.ingredients.milk<neutral.ingredients.milk);
  close(assert,hasty.energyMultiplier,1.8*1.6822619106267633/1.8006392322298812);
});
test('EX ingredient specialists receive the extra half ingredient per drop, only on favored berries',()=>{
  const p=profile('9',{carry:200,subskills:['Inventory Up S','Inventory Up M','Inventory Up L','Skill Level Up S','Skill Level Up M']}),berry=catalog.pokemon.get('9').berry;
  const settings={favorites:[berry],expert:{mainBerry:berry,mainSpeed:1,offSpeed:1,carry:0,bonus:'ingredient'}};
  const base=production(catalog,p,{...settings,expert:{...settings.expert,bonus:'berry'}}),bonus=production(catalog,p,settings);
  const slots=catalog.ingredientSlots(p).filter(x=>x.active),mean=slots.reduce((n,x)=>n+x.count,0)/slots.length;
  close(assert,Object.values(bonus.ingredients).reduce((a,n)=>a+n,0)/Object.values(base.ingredients).reduce((a,n)=>a+n,0),(mean+1.5)/mean);
  const off=production(catalog,p,{...settings,favorites:[]});close(assert,off.ingredients.milk,base.ingredients.milk);
});
