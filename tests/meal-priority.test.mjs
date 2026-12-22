import test from 'node:test';
import assert from 'node:assert/strict';
import {catalog,profile} from './helpers.mjs';
import {initialState} from '../web/core/storage.js';
import {mealWindow} from '../web/core/meal-planner.js';
import {mealStrategy} from '../web/core/meal-strategy.js';
import {suggestMealTime} from '../web/core/meal-time.js';
import {selectSingleMeal,saveSingleMeal} from '../web/core/single-meal.js';

const apple='FANCY_APPLE_JUICE',milk='WARM_MOOMOO_MILK',popcorn='EXPLOSION_POPCORN';
const now=new Date(2026,10,30,12),morning=new Date(2026,10,30,8);
const auto={recipeId:'auto'};
function fixture(level=10){
  const s=initialState();
  s.dishType='dessert';
  s.inventory={apple:8,milk:7};
  Object.assign(s.settings,{basePot:12,recipeLevels:{[milk]:60,[apple]:level}});
  return s;
}
const plan=(s,options=auto)=>selectSingleMeal(catalog,s,options,now);

test('automatic planning gives simple and large low-level dishes the same opportunity',()=>{
  for(const mode of ['balanced','even']){
    const s=fixture();
    s.settings.mealStrategy=mode;
    s.settings.recipeLevels[milk]=20;
    const result=plan(s);
    assert.equal(result.recipe.id,apple);
    assert.ok(result.strength<plan(s,{recipeId:milk}).strength);
    assert.equal(saveSingleMeal(catalog,s,result,auto,now).selectionMode,'auto');
    delete s.settings.recipeLevels[apple];
    s.inventory.milk=6;
    assert.equal(plan(s).recipe.id,apple);
    s.inventory={corn:15,oil:14,milk:7};
    s.settings.basePot=36;
    assert.equal(plan(s).recipe.id,popcorn);
  }
});

test('relative priority uses only upgraded recipes in the same category and ignores near ties',()=>{
  const s=fixture(16);
  Object.assign(s.settings.recipeLevels,{FANCY_APPLE_CURRY:48,BEANBURGER_CURRY:50});
  assert.ok(!plan(s).priority);
  Object.assign(s.settings.recipeLevels,{[popcorn]:40,CRAFT_SODA_POP:48});
  s.settings.mealStrategy='even';
  assert.ok(plan(s).priority);
  Object.assign(s.settings.recipeLevels,{[milk]:19,[popcorn]:18,CRAFT_SODA_POP:17});
  assert.ok(!plan(s).priority);
});

test('one priority per confirmed recipe and meal week, including plans crossing Monday 04:00',()=>{
  const s=fixture();
  s.settings.mealStrategy='even';
  s.meals=[{slot:mealWindow(morning).key,recipeId:apple}];
  assert.ok(!plan(s).priority);
  const sunday=new Date(2026,11,6,19);
  for(const [hour,priority] of [[3,false],[4,true]]){
    const forecastAt=new Date(2026,11,7,hour).toISOString();
    assert.equal(Boolean(selectSingleMeal(catalog,s,{...auto,forecastAt},sunday).priority),priority);
  }
});

test('manual, energy, target and explicit reservations retain control',()=>{
  const s=fixture();
  assert.equal(plan(s,{recipeId:milk}).recipe.id,milk);
  s.settings.mealTargetId=milk;
  for(const mode of ['target','balanced','energy','even']){
    s.settings.mealStrategy=mode;
    assert.equal(mealStrategy(catalog,s,now).targetId,['energy','even'].includes(mode)?null:milk);
    assert.equal(plan(s).recipe.id,mode==='even'?apple:milk);
  }
  s.plans=[{id:'saved',recipeId:milk,servings:1}];
  assert.equal(plan(s,{...auto,currentPlanId:'saved'}).recipe.id,milk);
  const hint=suggestMealTime(catalog,s,{mealRecipe:'auto',currentPlanId:'saved'},now);
  assert.equal(hint.recipeId,milk);
  assert.equal(hint.at,+now);
});

test('priority never bypasses capacity, protected inventory or earlier planned spending',()=>{
  for(const change of [s=>s.settings.basePot=7,s=>s.minimum.apple=1,
    s=>s.plans=[{id:'saved',recipeId:apple,servings:1}],
    s=>s.plannedMealUses=[{slot:mealWindow(morning).key,at:morning.toISOString(),used:{apple:1}}]]){
    const s=fixture();
    s.settings.mealStrategy='even';
    change(s);
    assert.equal(plan(s).recipe.id,milk);
  }
});

test('time suggestion takes the first opportunity even when waiting yields more energy',()=>{
  const s=fixture(),p=profile('9');
  s.profiles=[p];s.currentTeam=[p.id];s.inventory.milk=6;
  s.inventoryRecordedAt=now.toISOString();
  const before=structuredClone(s);
  const hint=suggestMealTime(catalog,s,{mealRecipe:'auto'},now);
  assert.equal(hint.recipeId,apple);
  assert.equal(hint.at,+now);
  assert.equal(hint.strength,plan(s).strength);
  assert.deepEqual(s,before);
  s.settings.mealStrategy='energy';
  const later=suggestMealTime(catalog,s,{mealRecipe:'auto'},now);
  assert.equal(later.recipeId,milk);
  assert.ok(later.at>hint.at&&later.strength>hint.strength);
});
