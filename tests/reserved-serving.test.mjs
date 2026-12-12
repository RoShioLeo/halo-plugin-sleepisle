import test from 'node:test';
import assert from 'node:assert/strict';
import {catalog,profile,MemoryStorage} from './helpers.mjs';
import {Store,initialState,validateState} from '../web/core/storage.js';
import {reservationStatus,selectSingleMeal,replaceSingleMeal,materializeSingleMeal} from '../web/core/single-meal.js';
import {mealWindow} from '../web/core/meal-planner.js';
import {createGameViews} from '../web/game-view.js';

const dinner=new Date(2026,11,12,19);
const curry='GRILLED_TAIL_CURRY',apple='FANCY_APPLE_CURRY';
const use={recipeId:curry,currentPlanId:'tails'};
function setup(){
  const state=initialState();
  state.inventory={tail:10,herb:27,apple:14,milk:25};
  state.plans=[{id:'tails',recipeId:curry,servings:2},{id:'apples',recipeId:apple,servings:2}];
  return state;
}
function storeOf(state){
  const storage=new MemoryStorage();storage.setItem('reserve',JSON.stringify(state));
  return new Store(catalog,storage,'reserve');
}
test('ready servings are reminders only, including when the same recipe is picked normally',()=>{
  const state=setup(),before=structuredClone(state);
  assert.deepEqual(reservationStatus(catalog,state,{},dinner).get('tails'),{ready:true,projected:false});
  for(const mealStrategy of ['balanced','energy','even','target']){
    const settings={...state.settings,mealStrategy,mealTargetId:curry};
    const meal=selectSingleMeal(catalog,{...state,settings},{recipeId:'auto'},dinner);
    assert.ok(meal.ok);assert.equal(meal.currentPlanId,null);assert.deepEqual(meal.used,{milk:25});
  }
  const manual=selectSingleMeal(catalog,state,{recipeId:curry},dinner);
  assert.equal(manual.ok,false);assert.equal(manual.currentPlanId,null);
  assert.deepEqual(state,before);
});
test('a partial batch unlocks exactly one serving, protects leftovers and debits once after reload',async()=>{
  const state=setup(),before=structuredClone(state);
  const result=selectSingleMeal(catalog,state,use,dinner);
  assert.equal(result.ok,true);assert.equal(result.currentPlanId,'tails');
  assert.equal(result.used.tail,8);assert.equal(result.used.herb,25);assert.equal(result.used.apple,undefined);
  assert.deepEqual(result.reserve.missing,{tail:6,herb:23});
  replaceSingleMeal(catalog,state,result,use,dinner);
  assert.deepEqual(state.plans,before.plans);assert.deepEqual(state.inventory,before.inventory);
  const store=storeOf(state),restored=store.load();
  const meal=materializeSingleMeal(catalog,restored,restored.mealPlanning,dinner);
  assert.equal(meal.currentPlanId,'tails');assert.ok(meal.ok);
  const cooked=await store.confirmMeal(0,meal,dinner);
  assert.equal(cooked.inventory.tail,2);assert.equal(cooked.inventory.herb,2);
  assert.equal(cooked.plans[0].servings,1);assert.deepEqual(cooked.plans[1],before.plans[1]);
  assert.deepEqual(await store.confirmMeal(cooked.revision,meal,dinner),cooked);
  assert.deepEqual(reservationStatus(catalog,cooked,{},dinner).get('tails').missing,{tail:6,herb:23});
});
test('pot, minimum stock, other dishes and current category restrict the same preview and plan',()=>{
  const state=setup();state.settings.actualPot=32;
  assert.match(reservationStatus(catalog,state,{},dinner).get('tails').reason,/1 个锅位/);
  assert.equal(selectSingleMeal(catalog,state,use,dinner).ok,false);
  state.settings.actualPot=33;state.minimum.tail=3;
  assert.match(reservationStatus(catalog,state,{},dinner).get('tails').reason,/预留冲突/);
  assert.equal(selectSingleMeal(catalog,state,use,dinner).ok,false);
  state.minimum.tail=2;
  assert.ok(selectSingleMeal(catalog,state,use,dinner).ok);
  const other=[...catalog.recipes.values()].find(r=>r.type!=='curry'&&r.ingredients.some(i=>i.id==='tail'&&i.quantity>2));
  state.plans.push({id:'other',recipeId:other.id,servings:1});
  const statuses=reservationStatus(catalog,state,{},dinner);
  assert.match(statuses.get('other').reason,/非本周/);assert.match(statuses.get('tails').reason,/预留冲突/);
  assert.equal(selectSingleMeal(catalog,state,use,dinner).ok,false);
  assert.throws(()=>selectSingleMeal(catalog,state,{recipeId:other.id,currentPlanId:'other'},dinner),/本周料理/);
});
test('a forecast never authorizes confirming ingredients that have not arrived',async()=>{
  const state=setup(),mon=profile('9');
  state.profiles=[mon];state.currentTeam=[mon.id];state.inventory={milk:6};state.dishType='dessert';
  state.plans=[{id:'milk',recipeId:'WARM_MOOMOO_MILK',servings:1}];
  const options={recipeId:state.plans[0].recipeId,currentPlanId:'milk',hours:12};
  assert.deepEqual(reservationStatus(catalog,state,options,dinner).get('milk'),{ready:true,projected:true});
  const result=selectSingleMeal(catalog,state,options,dinner);
  replaceSingleMeal(catalog,state,result,options,dinner);
  const meal=materializeSingleMeal(catalog,state,state.mealPlanning,dinner);
  assert.equal(meal.projected,true);
  const store=storeOf(state);
  await assert.rejects(store.confirmMeal(0,meal,dinner),/预测/);
  assert.equal(store.load().plans[0].servings,1);
});
test('a serving allocated to an earlier meal is not offered twice',()=>{
  const state=setup();state.plans[0].servings=1;
  state.plannedMealUses=[{slot:mealWindow(new Date(2026,11,12,12)).key,at:new Date(2026,11,12,13).toISOString(),
    used:{tail:8,herb:25},currentPlanId:'tails'}];
  assert.match(reservationStatus(catalog,state,{},dinner).get('tails').reason,/前餐/);
  assert.throws(()=>selectSingleMeal(catalog,state,use,dinner),/前餐/);
});
test('the dish and explicit use button are visible outside the dialog, without changing the archive',()=>{
  const state=validateState(catalog,setup()),foodDraft={mealRecipe:'auto'};
  const before=structuredClone(state);
  const ui=createGameViews({read:()=>({catalog,state,foodDraft}),e:String,image:()=>'',button:(action,text,cls,extra)=>'<button data-action="'+action+'" '+extra+'>'+text+'</button>'});
  const hint=ui.readyReservations();
  assert.ok(hint.includes(catalog.recipes.get(curry).name));assert.match(hint,/data-action="use-plan"/);assert.match(hint,/使用预留/);
  assert.match(ui.reservePlanCards(),/使用预留/);
  foodDraft.currentPlanId='tails';assert.ok(!ui.readyReservations().includes('data-id="tails"'));
  assert.deepEqual(state,before);
});
