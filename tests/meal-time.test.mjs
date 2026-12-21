import test from 'node:test';
import assert from 'node:assert/strict';
import {catalog,profile} from './helpers.mjs';
import {initialState} from '../web/core/storage.js';
import {recommendationWindow,suggestMealTime} from '../web/core/meal-time.js';
import {currentForecast} from '../web/core/week.js';
import {mealWindow} from '../web/core/meal-planner.js';
import {planningPreparation} from '../web/core/preparation.js';
import {selectSingleMeal} from '../web/core/single-meal.js';

const at=(h,m=0)=>new Date(2026,10,30,h,m);
const milk={mealRecipe:'WARM_MOOMOO_MILK'};
function fixture(n=0){
  const s=initialState(),p=profile('9');
  s.dishType='dessert';s.profiles=[p];s.currentTeam=[p.id];s.inventory={milk:n};
  s.inventoryRecordedAt=at(7,30).toISOString();
  return s;
}
test('target time is the first whole minute with all ingredients, from bag import',()=>{
  const s=fixture(2),now=at(8),before=structuredClone(s);
  const suggestion=suggestMealTime(catalog,s,milk,now);
  const rate=currentForecast(catalog,s).ingredients.milk;
  assert.equal(suggestion.at,+at(7,30)+Math.ceil(5*1440/rate)*60000);
  assert.equal(suggestion.item,'whistle');
  assert.equal(suggestion.itemAt,+now);
  assert.deepEqual(s,before);
  s.minimum={milk:2};
  assert.ok(suggestMealTime(catalog,s,milk,now).at>suggestion.at);
});
test('time suggestions leave one hour, handle midnight, previous meals and the last hour',()=>{
  const s=fixture();
  for(const [h,limit] of [[7,11],[14,17],[20,27]])assert.equal(recommendationWindow(s,{},at(h)).end,+at(limit));
  assert.equal(recommendationWindow(s,{},at(17,30)).end,+at(17,30));
  assert.equal(suggestMealTime(catalog,s,{...milk,forecastAt:at(8).toISOString()},at(13)),null);
  s.inventoryRecordedAt=at(10,30).toISOString();
  const result=suggestMealTime(catalog,s,milk,at(10,30));
  assert.equal(result.at,null);assert.equal(result.item,'whistle');
});
test('camp only suggested when it actually fixes the meal and no manual override is set',()=>{
  const s=fixture(7);s.currentTeam=[];s.settings.basePot=5;
  assert.equal(suggestMealTime(catalog,s,milk,at(8)).item,'camp');
  s.settings.actualPot=6;
  assert.equal(suggestMealTime(catalog,s,milk,at(8)).item,null);
  s.settings.actualPot=7;
  assert.equal(suggestMealTime(catalog,s,milk,at(8)).at,+at(8));
  s.inventory.milk=0;
  assert.equal(suggestMealTime(catalog,s,milk,at(8)).item,null);
});
test('next meal deducts prior use, projected supplies and items never change the real bag',()=>{
  const s=fixture(10);s.currentTeam=[];
  const next={...milk,forecastAt:at(12).toISOString()};
  assert.equal(suggestMealTime(catalog,s,next,at(9)).at,+at(12));
  s.plannedMealUses=[{slot:mealWindow(at(8)).key,at:at(8).toISOString(),used:{milk:5}}];
  assert.equal(suggestMealTime(catalog,s,next,at(9)).at,null);
  assert.equal(s.inventory.milk,10);
});
test('automatic recommendation reproduces the advertised recipe and strength with the actual planner',()=>{
  const s=fixture(6),now=at(9),draft={mealRecipe:'auto'};
  const before=structuredClone(s),hint=suggestMealTime(catalog,s,draft,now);
  assert.ok(hint.at>=now&&hint.at<=at(11));
  const options=planningPreparation(catalog,s,{forecastAt:new Date(hint.at).toISOString()},now);
  const planned=selectSingleMeal(catalog,s,{...options,recipeId:'auto'},now);
  assert.equal(planned.strength,hint.strength);
  assert.equal(planned.recipe.id,hint.recipeId);
  assert.ok(hint.strength>=hint.initial);
  assert.deepEqual(s,before);
});
