import test from 'node:test';
import assert from 'node:assert/strict';
import {catalog,profile} from './helpers.mjs';
import {initialState} from '../web/core/storage.js';
import {recipesFromSupply,currentTeamRecipes} from '../web/core/recipe-supply.js';

const recipe=(id,ingredients,type='curry',order=0)=>({id,type,order,ingredients:Object.entries(ingredients).map(([id,quantity])=>({id,quantity}))});
const fixture=(...recipes)=>({recipes:new Map(recipes.map(r=>[r.id,r]))});
function teamState(member=profile('9')){
  const state=initialState();state.profiles=[member];state.currentTeam=[member.id];state.dishType='dessert';return state;
}

test('one serving waits for the slowest ingredient rather than adding parallel collection times',()=>{
  const result=recipesFromSupply(fixture(recipe('dish',{milk:10,apple:6})),{milk:24,apple:12},'curry');
  assert.equal(result.length,1);assert.equal(result[0].hours,12);
  assert.equal(recipesFromSupply(fixture(recipe('dish',{milk:10})),{milk:23},'curry')[0].hours,10.5);
});
test('all main ingredients require positive finite supply and only this week cuisine is listed',()=>{
  const data=fixture(recipe('milk',{milk:5}),recipe('salad',{milk:5},'salad'),recipe('mixed',{}),recipe('missing',{milk:5,apple:1}));
  assert.deepEqual(recipesFromSupply(data,{milk:12},'curry').map(x=>x.recipe.id),['milk']);
  for(const apple of [0,-1,NaN,Infinity,'12'])assert.equal(recipesFromSupply(data,{milk:12,apple},'curry').some(x=>x.recipe.id==='missing'),false);
});
test('recipes are ordered by collection time with stable game-order ties and no input changes',()=>{
  const data=fixture(recipe('slow',{milk:10},'curry',0),recipe('second',{milk:5},'curry',2),recipe('first',{milk:5},'curry',1)),supply={milk:24},before=structuredClone([...data.recipes]);
  assert.deepEqual(recipesFromSupply(data,supply,'curry').map(x=>x.recipe.id),['first','second','slow']);
  assert.deepEqual([...data.recipes],before);assert.deepEqual(supply,{milk:24});
});
test('team recipes ignore the bag, reserves, recipe levels and current pot limit',()=>{
  const state=teamState(),baseline=currentTeamRecipes(catalog,state);assert.ok(baseline.available);assert.ok(baseline.recipes.length);
  state.inventory=Object.fromEntries([...catalog.ingredients.keys()].map(id=>[id,9999]));state.minimum={milk:9999};state.plans=[{id:'reserve',recipeId:baseline.recipes[0].recipe.id,servings:21}];state.settings.basePot=1;state.settings.actualPot=1;
  state.settings.recipeLevels={[baseline.recipes[0].recipe.id]:70};const before=structuredClone(state);
  assert.deepEqual(currentTeamRecipes(catalog,state),baseline);assert.deepEqual(state,before);
  assert.ok(baseline.recipes.every(x=>x.hours>0));
});
test('ingredient skills and locked future ingredient slots do not extend ordinary-help coverage',()=>{
  const species=catalog.pokemon.get('9'),ingredients=species.ingredientOptions.map(options=>options.at(-1).id),state=teamState(profile('9',{level:29,skillLevel:1,ingredients}));
  const data=Object.create(catalog);data.recipes=new Map([...catalog.recipes,['future',recipe('future',{[ingredients[0]]:2,[ingredients[1]]:1},'dessert')]]);
  assert.equal(catalog.data.mainSkills[species.mainSkill].kind,'ingredients');
  const first=currentTeamRecipes(data,state);assert.ok(first.available);assert.ok(first.recipes.length);
  assert.ok(first.recipes.every(x=>x.recipe.ingredients.every(item=>item.id===ingredients[0])));
  state.profiles[0].skillLevel=8;assert.deepEqual(currentTeamRecipes(data,state),first);
  state.profiles[0].level=60;const unlocked=currentTeamRecipes(data,state);
  assert.ok(unlocked.recipes.some(x=>x.recipe.id==='future'));
});
test('an unset or incomplete team stays unknown instead of reporting zero viable recipes',()=>{
  const empty=currentTeamRecipes(catalog,initialState());assert.equal(empty.available,false);assert.ok(empty.missing.length);assert.deepEqual(empty.recipes,[]);
  const incomplete=currentTeamRecipes(catalog,teamState(profile('9',{nature:null})));assert.equal(incomplete.available,false);assert.ok(incomplete.missing.length);assert.deepEqual(incomplete.recipes,[]);
});
