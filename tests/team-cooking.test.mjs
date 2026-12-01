import test from 'node:test';
import assert from 'node:assert/strict';
import {catalog,profile,close} from './helpers.mjs';
import {Catalog} from '../web/core/catalog.js';
import {recipeEnergy} from '../web/core/food.js';
import {sustainableCooking} from '../web/core/team-cooking.js';
import {evaluateTeam,recommendTeams} from '../web/core/team.js';

const juice='STALWART_VEGETABLE_JUICE';
const smallCatalog=()=>new Catalog({...catalog.data,recipes:[
  {id:'APPLE',name:'Apple',type:'curry',quantity:1,bonus:0,ingredients:[{id:'apple',quantity:1}]},
  {id:'APPLE_MILK',name:'Apple milk',type:'curry',quantity:3,bonus:300,ingredients:[{id:'apple',quantity:2},{id:'milk',quantity:1}]}
]});
function checkBudget(c,plan,supply,settings={}){
  const used={...plan.fillers};let energy=0,servings=0;
  for(const meal of plan.meals.filter(m=>!m.mixed)){
    const recipe=c.recipes.get(meal.id);servings+=meal.servings;
    for(const item of recipe.ingredients)used[item.id]=(used[item.id]||0)+item.quantity*meal.servings;
    energy+=recipeEnergy(c,recipe,settings.recipeLevels?.[recipe.id]||1)*meal.servings;
  }
  for(const [id,n]of Object.entries(plan.fillers))energy+=n*c.ingredients.get(id).energy;
  assert.ok(servings<=3+1e-7);
  assert.ok(plan.meals.reduce((n,m)=>n+m.servings,0)<=3+1e-7);
  assert.ok(Object.values(used).reduce((a,b)=>a+b,0)<=plan.capacity*3+1e-7);
  for(const [id,n]of Object.entries(used)){
    assert.ok(n<=(supply[id]||0)+1e-7,id+' exceeds daily supply');
    close(assert,n,plan.used[id]);
  }
  close(assert,energy*(1+(settings.areaBonus||0)/100),plan.energy,1e-6);
}

test('5.4 daily tomatoes support 0.6 vegetable juices, never two servings from imaginary stock',()=>{
  const c=new Catalog({...catalog.data,recipes:[catalog.recipes.get(juice)]}),supply={tomato:5.4,apple:20};
  const plan=sustainableCooking(c,supply,{basePot:51},'dessert');
  close(assert,plan.meals.find(m=>m.id===juice).servings,.6);
  assert.ok(plan.used.tomato<=5.4+1e-8);checkBudget(c,plan,supply);
});

test('team scores ignore stock, reservations, selected meals, clock and temporary pot expansions',()=>{
  const members=['9','6','3','26','282'].map(id=>profile(id)),settings={basePot:51,areaBonus:35};
  const before=structuredClone(members),baseline=evaluateTeam(catalog,members,settings,'curry');
  const context={inventory:Object.fromEntries([...catalog.ingredients.keys()].map(id=>[id,9999])),minimum:{tail:9999},plans:[{id:'reserve',recipeId:juice,servings:21}],recipeId:'missing',times:[{hours:0},{hours:100},{hours:200}]};
  const edited=evaluateTeam(catalog,members,{...settings,actualPot:1000,skillBonus:200,eventPotBonus:1000,sunday:true},'curry',null,context);
  close(assert,edited.score,baseline.score);assert.deepEqual(edited.cooking,baseline.cooking);
  assert.equal(edited.periodHours,24);assert.equal(edited.capacity,51);assert.deepEqual(members,before);
  checkBudget(catalog,baseline.cooking.plan,baseline.ingredients,settings);
});

test('daily recipe blends share one ingredient budget and match a hand-solvable optimum',()=>{
  const c=smallCatalog(),supply={apple:3,milk:1},plan=sustainableCooking(c,supply,{basePot:3});
  close(assert,plan.energy,recipeEnergy(c,c.recipes.get('APPLE_MILK'))+c.ingredients.get('apple').energy);
  close(assert,plan.meals.find(m=>m.id==='APPLE_MILK').servings,1);checkBudget(c,plan,supply);
});

test('target dish portions take priority before energy with no invented weighting constant',()=>{
  const c=smallCatalog(),supply={apple:3,milk:1},plan=sustainableCooking(c,supply,{basePot:3},'curry','APPLE');
  close(assert,plan.targetMeals,3);close(assert,plan.meals.find(m=>m.id==='APPLE').servings,3);
  assert.ok(plan.energy<sustainableCooking(c,supply,{basePot:3}).energy);checkBudget(c,plan,supply);
});

test('ordinary capacity excludes Sunday and one-off expansion, while camp, levels and area remain effective',()=>{
  const c=smallCatalog(),supply={apple:2,milk:1},settings={basePot:2,actualPot:200,skillBonus:100,eventPotBonus:100,sunday:true};
  const ordinary=sustainableCooking(c,supply,settings);assert.equal(ordinary.capacity,2);assert.ok(ordinary.meals.every(m=>m.id!=='APPLE_MILK'));
  const camp={...settings,goodCamp:true,areaBonus:50,recipeLevels:{APPLE_MILK:30}},plan=sustainableCooking(c,supply,camp);
  assert.equal(plan.capacity,3);close(assert,plan.energy,recipeEnergy(c,c.recipes.get('APPLE_MILK'),30)*1.5);
  checkBudget(c,plan,supply,camp);
});

test('empty or fractional supply stays bounded, rejects invalid rates and leaves inputs unchanged',()=>{
  assert.equal(sustainableCooking(catalog,{}).energy,0);assert.deepEqual(sustainableCooking(catalog,{}).meals,[]);
  const c=smallCatalog(),supply={milk:.5},settings={basePot:3},before=structuredClone({supply,settings});
  const plan=sustainableCooking(c,supply,settings);close(assert,plan.energy,.5*c.ingredients.get('milk').energy);
  close(assert,plan.meals[0].servings,.5);checkBudget(c,plan,supply);assert.deepEqual({supply,settings},before);
  for(const value of [-1,NaN,Infinity,'5'])assert.throws(()=>sustainableCooking(c,{milk:value}));
});

test('fractional plans remain feasible and never lose to independently enumerated quarter-serving blends',()=>{
  const c=smallCatalog(),appleEnergy=c.ingredients.get('apple').energy,milkEnergy=c.ingredients.get('milk').energy;
  for(const apple of [.5,2,3.5,5])for(const milk of [.25,1,2]){
    const supply={apple,milk},plan=sustainableCooking(c,supply,{basePot:3});let best=0;
    for(let a=0;a<=3;a+=.25)for(let b=0;b<=3-a;b+=.25){
      const remainingApple=apple-a-2*b,remainingMilk=milk-b;if(remainingApple<0||remainingMilk<0)continue;
      let room=9-a-3*b;const milkFiller=Math.min(room,remainingMilk);room-=milkFiller;
      const appleFiller=Math.min(room,remainingApple);
      best=Math.max(best,a*recipeEnergy(c,c.recipes.get('APPLE'))+b*recipeEnergy(c,c.recipes.get('APPLE_MILK'))+milkFiller*milkEnergy+appleFiller*appleEnergy);
    }
    assert.ok(plan.energy>=best-1e-6);checkBudget(c,plan,supply);
  }
});

test('owned-box recommendations and baseline stay independent of a full or empty bag',()=>{
  for(const count of [6,12]){
    const profiles=Array.from({length:count},(_,i)=>profile(['9','6','3','26','282','113'][i%6],{id:'owned-'+i})),args={profiles,currentTeam:profiles.slice(0,5).map(p=>p.id),settings:{basePot:51},type:'dessert'};
    const before=recommendTeams(catalog,args),after=recommendTeams(catalog,{...args,context:{inventory:Object.fromEntries([...catalog.ingredients.keys()].map(id=>[id,9999]))}});
    assert.deepEqual(after,before);
    for(const team of after.teams)checkBudget(catalog,team.cooking.plan,team.ingredients,args.settings);
  }
});
