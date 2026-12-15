import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { catalog,profile,MemoryStorage } from './helpers.mjs';
import { Catalog } from '../web/core/catalog.js';
import { Store,initialState,validateState } from '../web/core/storage.js';
import { switchIsland,rememberIsland,weekKey,weekNeedsUpdate,currentForecast,forecastSettings,projectedInventory,waitForIngredients,potExpansionPresets } from '../web/core/week.js';
import { planMeal,mixedRecipe } from '../web/core/food.js';
import { recommendTeams } from '../web/core/team.js';
import { production } from '../web/core/math.js';

test('display catalog preserves recipe IDs and formulas while adding Traditional names, simplified names and game order',()=>{
  const details=JSON.parse(fs.readFileSync(new URL('../web/data/game-details.json',import.meta.url)));
  const localized=new Catalog({...catalog.data,gameDetails:details});
  assert.equal(Object.keys(details.recipes).length,catalog.recipes.size);
  assert.equal(new Set(Object.values(details.recipes).map(x=>x.order)).size,catalog.recipes.size);
  for(const recipe of catalog.recipes.values())assert.deepEqual(localized.recipes.get(recipe.id).ingredients,recipe.ingredients);
  const apple=localized.recipes.get('FANCY_APPLE_CURRY');assert.equal(apple.name,'特选苹果咖哩');assert.equal(apple.traditional,'特選蘋果咖哩');assert.equal(apple.order,1001);
  assert.ok(apple.aliases.includes('Fancy Apple Curry'));assert.ok(mixedRecipe('curry').image.endsWith('mixedcurry.png'));
});

test('legacy archive migration retains box, recipe levels and active team',()=>{
  const legacy=initialState();delete legacy.islandId;delete legacy.islands;delete legacy.week;
  legacy.profiles=[profile('9')];legacy.currentTeam=['p-9'];legacy.inventory={tail:4};legacy.settings.recipeLevels.FANCY_APPLE_CURRY=23;legacy.settings.areaBonus=35;
  const migrated=validateState(catalog,legacy);assert.equal(migrated.islandId,'greengrass');assert.equal(migrated.inventory.tail,4);assert.equal(migrated.settings.recipeLevels.FANCY_APPLE_CURRY,23);assert.deepEqual(migrated.islands.greengrass.currentTeam,['p-9']);assert.equal(migrated.islands.greengrass.areaBonus,35);
});

test('switching islands restores each bonus and team, applies fixed berries and keeps the weekly dish separate',async()=>{
  const store=new Store(catalog,new MemoryStorage());let state=await store.mutate(0,s=>{s.profiles=[profile('9'),profile('6')];s.currentTeam=['p-9'];s.settings.areaBonus=10;});
  state=await store.mutate(state.revision,s=>{switchIsland(s,'cyan');s.settings.areaBonus=35;s.currentTeam=['p-6'];s.dishType='salad';rememberIsland(s);});
  assert.deepEqual(state.favorites,['oran','pamtre','pecha']);
  state=await store.mutate(state.revision,s=>switchIsland(s,'greengrass'));assert.equal(state.settings.areaBonus,10);assert.deepEqual(state.currentTeam,['p-9']);assert.equal(state.dishType,'salad');
  state=await store.mutate(state.revision,s=>switchIsland(s,'cyan'));assert.equal(state.settings.areaBonus,35);assert.deepEqual(state.currentTeam,['p-6']);assert.deepEqual(store.load().islands,state.islands);
});

test('island records reject unknown fields, duplicate teams and invalid EX main berry',()=>{
  const state=initialState();state.profiles=[profile('9')];state.islands.fake={areaBonus:0,favorites:[],currentTeam:[]};assert.throws(()=>validateState(catalog,state),/岛屿/);
  delete state.islands.fake;state.islands.cyan={areaBonus:0,favorites:[],currentTeam:['p-9','p-9']};assert.throws(()=>validateState(catalog,state),/重复/);
  delete state.islands.cyan;state.islandId='cyan-ex';state.favorites=['leppa'];assert.throws(()=>validateState(catalog,state),/主树果/);
});

test('forecast uses only complete current members and projections never change the actual bag',()=>{
  const state=initialState();state.profiles=[profile('9')];state.currentTeam=['p-9'];const forecast=currentForecast(catalog,state);assert.equal(forecast.available,true);
  const actual={tail:4,apple:7},snapshot=structuredClone(actual);const projected=projectedInventory(actual,{available:true,ingredients:{apple:9.9,tail:4}},6);
  assert.deepEqual(actual,snapshot);assert.equal(projected.inventory.apple,9);assert.equal(projected.inventory.tail,5);
  assert.deepEqual(projectedInventory(actual,forecast,0).inventory,actual);
  assert.equal(waitForIngredients({tail:6},actual,{available:true,ingredients:{tail:4}}).hours,12);
  assert.deepEqual(waitForIngredients({tail:6},actual,{available:true,ingredients:{tail:4}},8.5),{ready:false,hours:4,missing:{tail:1}});
  assert.equal(waitForIngredients({cacao:1},actual,{available:true,ingredients:{tail:4}}).hours,null);assert.deepEqual(waitForIngredients({cacao:1,tail:6},actual,{available:true,ingredients:{tail:4}}).missing,{cacao:1,tail:2});
  state.profiles[0].nature=null;assert.equal(currentForecast(catalog,state).available,false);assert.throws(()=>projectedInventory(actual,currentForecast(catalog,state),6),/补齐/);
});

test('a projected meal cannot consume the actual bag even when actual ingredients already suffice',async()=>{
  const store=new Store(catalog,new MemoryStorage());const state=await store.mutate(0,s=>{s.inventory={apple:7};s.settings.basePot=7;});
  const projected=projectedInventory(state.inventory,{available:true,ingredients:{apple:4}},6);
  const meal=planMeal(catalog,{inventory:projected.inventory,recipeId:'FANCY_APPLE_CURRY',settings:state.settings});assert.equal(meal.ok,true);meal.projected=true;
  await assert.rejects(()=>store.confirmMeal(state.revision,meal),/预测/);assert.deepEqual(store.load().inventory,{apple:7});assert.equal(store.load().revision,state.revision);
});

test('legacy team directions use the same total energy for the current team and all recommendations',()=>{
  const profiles=['9','6','3','26','80','94'].map(id=>profile(id));
  const args={profiles,currentTeam:profiles.slice(0,5).map(p=>p.id),type:'curry'};
  const settings={...initialState().settings,favorites:['grepa']};
  const expected=recommendTeams(catalog,{...args,settings});
  assert.ok(expected.teams.length);
  for(const team of [expected.baseline,...expected.teams]){
    assert.equal(team.score,team.berryEnergy+team.skillEnergy+team.cookingEnergy);
  }
  for(const teamMode of ['berries','ingredients']){
    const legacy={...settings,teamMode};
    assert.equal(validateState(catalog,{...initialState(),settings:legacy}).settings.teamMode,'balanced');
    const result=recommendTeams(catalog,{...args,settings:legacy});
    assert.deepEqual(result.teams,expected.teams);
    assert.equal(result.baseline.score,expected.baseline.score);
  }
});

test('EX forecast includes its selected main berry and camp does not multiply an explicitly recorded carry twice',()=>{
  const state=initialState();state.profiles=[profile('9')];state.currentTeam=['p-9'];switchIsland(state,'cyan-ex');state.currentTeam=['p-9'];state.favorites=['oran','pamtre','pecha'];state.week.expertBonus='ingredient';
  const settings=forecastSettings(state),normal=production(catalog,state.profiles[0],{}),ex=production(catalog,state.profiles[0],settings);
  assert.ok(ex.rates.frequency<normal.rates.frequency);assert.ok(ex.effect.amount>normal.effect.amount);
  const camp=production(catalog,state.profiles[0],{...settings,goodCamp:true});assert.equal(camp.carry,state.profiles[0].carry);assert.ok(camp.rates.frequency<ex.rates.frequency);
});

test('weekly rollover follows local Monday at 04:00',()=>{
  assert.equal(weekKey(new Date(2026,10,30,3,59)),'2026-11-23');assert.equal(weekKey(new Date(2026,10,30,4,0)),'2026-11-30');
});
test('weekly reminder appears after Monday 04:00 and remains until this week is explicitly confirmed',()=>{
  const state=initialState();state.week.key='2026-11-23';
  assert.equal(weekNeedsUpdate(state,new Date(2026,10,30,3,59)),false);
  assert.equal(weekNeedsUpdate(state,new Date(2026,10,30,4,0)),true);
  assert.equal(weekNeedsUpdate(state,new Date(2026,11,2,12)),true);
  assert.equal(state.week.key,'2026-11-23');
  state.week.key=weekKey(new Date(2026,10,30,4));
  assert.equal(weekNeedsUpdate(state,new Date(2026,11,2,12)),false);
});
test('pot shortcuts use only current members and actual skill levels, deduplicate amounts and include EX main berry bonus',()=>{
  const state=initialState();
  state.profiles=[profile('81',{skillLevel:1}),profile('82',{skillLevel:3}),profile('462',{skillLevel:3}),profile('9')];
  assert.deepEqual(potExpansionPresets(catalog,state),[]);
  state.currentTeam=['p-81','p-82','p-462','p-9'];
  assert.deepEqual(potExpansionPresets(catalog,state),[7,12]);
  state.currentTeam=['p-9'];assert.deepEqual(potExpansionPresets(catalog,state),[]);
  state.currentTeam=['p-81'];state.profiles[0].skillLevel=null;assert.deepEqual(potExpansionPresets(catalog,state),[]);
  state.profiles[0].skillLevel=1;state.islandId='cyan-ex';state.favorites=[catalog.pokemon.get('81').berry];
  assert.deepEqual(potExpansionPresets(catalog,state),[10]);
  assert.equal(state.profiles[0].skillLevel,1);assert.equal(state.settings.skillBonus,0);
});
