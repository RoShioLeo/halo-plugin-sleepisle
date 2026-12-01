import test from 'node:test';
import assert from 'node:assert/strict';
import {catalog,profile,close,MemoryStorage} from './helpers.mjs';
import {actualFrequency,frequency,grade,production,profileAtLevel,wakingEnergy} from '../web/core/math.js';
import {forecastTeam,recommendTeams,evaluateTeam} from '../web/core/team.js';
import {ingredientUses} from '../web/core/uses.js';
import {Catalog} from '../web/core/catalog.js';
import {planMeals,mealSchedule} from '../web/core/meal-planner.js';
import {Store,initialState,validateState} from '../web/core/storage.js';
import {planMeal} from '../web/core/food.js';

test('recorded panel speed changes actual output but not normalized grading or other level projections',()=>{
  const p=profile('9'),recorded={...p,observedFrequency:3600};
  assert.equal(actualFrequency(catalog,recorded),3600);
  assert.equal(production(catalog,recorded).rates.frequency,3600);
  assert.notEqual(production(catalog,recorded).ingredients.milk,production(catalog,p).ingredients.milk);
  assert.equal(grade(catalog,recorded,40).score,grade(catalog,p,40).score);
  const bonus=production(catalog,recorded,{goodCamp:true},1);
  close(assert,bonus.rates.frequency,Math.floor(3600*frequency(catalog,p,40,1,1/1.2)/frequency(catalog,p)));
  const projected=profileAtLevel(catalog,recorded,60);
  assert.equal(projected.observedFrequency,null);
  assert.equal(actualFrequency(catalog,projected),frequency(catalog,projected));
});

test('sleep recovery bonus affects the team sleep recovery, preserves its own 105 cap, and unlocks by level',()=>{
  const p=profile('9',{nature:'Lonely'}),support=profile('25',{subskills:['Energy Recovery Bonus','Helping Speed M',null,null,null]});
  const before=forecastTeam(catalog,[p,{...support,subskills:['Inventory Up S','Helping Speed M',null,null,null]}]);
  const after=forecastTeam(catalog,[p,support]);
  assert.ok(after.members[0].wakingEnergy>before.members[0].wakingEnergy);
  assert.ok(after.members[0].helpsPerDay>before.members[0].helpsPerDay);
  assert.equal(after.members[1].wakingEnergy,105);
  assert.equal(wakingEnergy(catalog.natures.get('Hardy'),.7,false),100);
  assert.equal(wakingEnergy(catalog.natures.get('Hardy'),.7,true),105);
  assert.equal(production(catalog,{...support,level:9}).sleepBonus,0);
  assert.equal(grade(catalog,support,40).score,grade(catalog,{...support,subskills:['Inventory Up S','Helping Speed M',null,null,null]},40).score);
});

test('ingredient routes change use and substitutes without inventing score points or complete meal counts',()=>{
  const milk=profile('9',{ingredients:['milk','milk','milk']}),cacao=profile('9',{id:'cacao',ingredients:['milk','cacao','cacao']});
  assert.equal(grade(catalog,milk,40).score,grade(catalog,cacao,40).score);
  const usage=ingredientUses(catalog,cacao,{profiles:[milk],settings:{basePot:57},type:'dessert'},40);
  assert.ok(usage.available);assert.ok(usage.items.find(x=>x.id==='cacao').alternatives===0);
  assert.ok(usage.items.find(x=>x.id==='milk').bestPeer.daily>usage.items.find(x=>x.id==='milk').daily);
  const ditto=profile('132',{ingredients:['oil','leek','tail']}),context={profiles:[],plans:[{recipeId:'GRILLED_TAIL_CURRY',servings:1}],inventory:{tail:4},settings:{basePot:57}};
  assert.equal(ingredientUses(catalog,ditto,context,40).items.some(x=>x.id==='tail'),false);
  const future=ingredientUses(catalog,ditto,context,60);assert.ok(future.projected);assert.equal(future.items.find(x=>x.id==='tail').reserveMissing,4);
  assert.match(future.advice,/预留缺口/);
});

const smallCatalog=()=>new Catalog({...catalog.data,recipes:[
  {id:'APPLE',name:'Apple',type:'curry',quantity:1,bonus:0,ingredients:[{id:'apple',quantity:1}]},
  {id:'APPLE_MILK',name:'Apple milk',type:'curry',quantity:3,bonus:300,ingredients:[{id:'apple',quantity:2},{id:'milk',quantity:1}]}
]});
test('three-meal planning sacrifices immediate filler to unlock a more valuable future main course',()=>{
  const c=smallCatalog(),inventory={apple:3},settings={basePot:3},original=structuredClone(inventory);
  const result=planMeals(c,{inventory,supply:{milk:4},settings,recipeId:'APPLE',type:'curry',times:[{hours:0},{hours:6},{hours:12}]});
  assert.ok(result.ok);assert.equal(result.first.extra.apple||0,0);assert.equal(result.held.apple,2);
  assert.ok(result.improvement>0);assert.ok(result.meals.some(m=>m.recipe.id==='APPLE_MILK'));
  assert.equal(result.first.remaining.milk||0,0);assert.equal(result.first.projected,false);
  assert.equal(result.meals[1].projected,true);assert.deepEqual(inventory,original);
  for(const meal of result.meals)assert.ok(Object.values(meal.remaining).every(n=>n>=0));
});
test('rolling planning protects opted-in partial stock and counts cumulative arrivals without repeated rounding loss',()=>{
  const c=smallCatalog(),result=planMeals(c,{inventory:{apple:4,tail:4},minimum:{tail:8},supply:{milk:4},settings:{basePot:3,skillBonus:2},times:[{hours:0},{hours:3},{hours:6}]});
  assert.ok(result.ok);assert.equal(result.meals[0].capacity.total,5);assert.equal(result.meals[1].capacity.total,3);
  assert.equal(result.meals[1].incoming.milk,0);assert.equal(result.meals[2].incoming.milk,1);
  for(const meal of result.meals)assert.equal(meal.remaining.tail,4);
  const reserve=planMeals(c,{inventory:{apple:2},plans:[{id:'r',recipeId:'APPLE',servings:2}],settings:{basePot:1},times:[{hours:0},{hours:6},{hours:12}]});
  assert.ok(reserve.ok);assert.equal(reserve.meals.filter(m=>m.currentPlanId==='r').length,2);
});
test('fixed missing dishes report a gap and only give waiting time with known supply; schedule honors edited times',()=>{
  const c=smallCatalog(),args={inventory:{apple:2},recipeId:'APPLE_MILK',settings:{basePot:3},times:[{hours:0},{hours:6},{hours:12}]};
  const missing=planMeals(c,args);assert.equal(missing.ok,false);assert.equal(missing.waitHours,null);assert.equal(missing.missing.milk,1);
  assert.equal(planMeals(c,{...args,supply:{milk:4}}).waitHours,6);
  const times=mealSchedule(new Date(2026,10,29,20),0,[8,12,18]);assert.deepEqual(times.map(t=>t.hours),[0,12,16]);
  assert.throws(()=>mealSchedule(new Date(),0,[8,8,18]));
});

test('small three-meal plans match independent exhaustive ingredient allocations',()=>{
  const c=smallCatalog(),recipes=[...c.recipes.values(),{id:'mixed-curry',ingredients:[],quantity:0}];
  for(const apple of [2,3,4])for(const milk of [0,1]){
    function search(i,stock){
      if(i===3)return 0;
      const available={...stock,milk:(stock.milk||0)+(i===0?0:1)};let best=0;
      for(const r of recipes){
        const main=planMeal(c,{inventory:available,recipeId:r.id,settings:{basePot:3},extraLimit:0,avoidOtherRecipes:false});if(!main.ok)continue;
        for(let a=0;a<=Math.min(main.remaining.apple||0,3-r.quantity);a++)for(let m=0;m<=Math.min(main.remaining.milk||0,3-r.quantity-a);m++){
          const energy=main.mainEnergy+a*c.ingredients.get('apple').energy+m*c.ingredients.get('milk').energy;
          best=Math.max(best,energy+search(i+1,{apple:(main.remaining.apple||0)-a,milk:(main.remaining.milk||0)-m}));
        }
      }
      return best;
    }
    const args={inventory:{apple,milk},supply:{milk:4},settings:{basePot:3},times:[{hours:0},{hours:6},{hours:12}],avoidOtherRecipes:false};
    const result=planMeals(c,args);assert.equal(result.energy,search(0,args.inventory));assert.ok(result.energy>=result.baselineEnergy);
  }
});

test('only the actual first meal can be committed; future plans do not write or consume future stock',async()=>{
  const c=smallCatalog(),store=new Store(c,new MemoryStorage());let state=await store.mutate(0,s=>{s.inventory={apple:3};s.settings.basePot=3;});
  const result=planMeals(c,{inventory:state.inventory,supply:{milk:4},recipeId:'APPLE',settings:state.settings,times:[{hours:0},{hours:6},{hours:12}]});
  await assert.rejects(()=>store.confirmMeal(state.revision,result.meals[1]),/预测/);
  state=await store.confirmMeal(state.revision,result.first);assert.equal(state.inventory.apple,2);assert.equal(state.inventory.milk||0,0);
});

test('team cooking uses sustainable daily supply while short-term meal planning keeps stock and one-off capacity',()=>{
  const members=['9','6','3','26','282'].map(id=>profile(id)),settings={basePot:51,actualPot:60,skillBonus:7,areaBonus:35};
  const context={inventory:{apple:30,milk:30,tail:4},minimum:{tail:4},plans:[],times:[{hours:0},{hours:8},{hours:24}]};
  const team=evaluateTeam(catalog,members,settings,'curry',null,context);
  const food=planMeals(catalog,{...context,supply:team.ingredients,settings,type:'curry'});
  assert.equal(team.cooking.plan.basis,'sustainable-daily');assert.equal(team.capacity,51);
  close(assert,team.totalEnergy,team.berryEnergy+team.skillEnergy+team.cookingEnergy);
  assert.equal(food.first.capacity.total,60);assert.equal(food.meals[1].capacity.total,51);
  for(const [id,n]of Object.entries(team.cooking.plan.used))assert.ok(n<=(team.ingredients[id]||0)+1e-7);
});

test('small owned boxes match exhaustive team comparisons and applying ids preserves the displayed captain',()=>{
  const profiles=['9','6','3','26','282','113'].map(id=>profile(id)),settings={basePot:51,teamMode:'balanced'},currentTeam=profiles.slice(0,5).map(p=>p.id);
  const result=recommendTeams(catalog,{profiles,settings,currentTeam,type:'curry'});
  const exhaustive=profiles.map((_,i)=>evaluateTeam(catalog,profiles.filter((p,j)=>i!==j),settings,'curry').score);
  assert.equal(result.method,'exhaustive-owned-combinations');assert.equal(result.teams[0].score,Math.max(...exhaustive));
  assert.equal(result.teams.length,3);
  for(const t of result.teams){assert.deepEqual(t.ids,t.members.map(m=>m.profile.id));if(t.ids.includes(currentTeam[0]))assert.equal(t.ids[0],currentTeam[0]);}
});

test('larger boxes search multiple candidates, keep locks and use actual healing gains without a constant support score',()=>{
  const profiles=Array.from({length:12},(_,i)=>profile(['9','6','3','26','282','113'][i%6],{id:'large-'+i}));
  const currentTeam=profiles.slice(0,5).map(p=>p.id),result=recommendTeams(catalog,{profiles,currentTeam,settings:{basePot:51,teamMode:'berries'},locked:['large-0'],excluded:['large-11']});
  assert.equal(result.method,'beam-and-swap');assert.ok(result.evaluated>1);
  assert.ok(result.teams.every(t=>t.ids.includes('large-0')&&!t.ids.includes('large-11')));
  assert.ok(result.teams[0].score>=result.baseline.score);
});

test('edited meal times survive archive migration and duplicate or out-of-range hours fail validation',()=>{
  const state=initialState();state.settings.mealHours=[9,13,19];assert.deepEqual(validateState(catalog,state).settings.mealHours,[9,13,19]);
  delete state.settings.mealHours;assert.deepEqual(validateState(catalog,state).settings.mealHours,[8,12,18]);
  state.settings.mealHours=[8,8,18];assert.throws(()=>validateState(catalog,state),/不同/);
  state.settings.mealHours=[8,12,24];assert.throws(()=>validateState(catalog,state),/用餐时间/);
  state.settings.mealHours='bad';assert.throws(()=>validateState(catalog,state),/用餐时间/);
});
