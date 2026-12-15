import test from 'node:test';
import assert from 'node:assert/strict';
import {catalog,profile,close} from './helpers.mjs';
import {Catalog} from '../web/core/catalog.js';
import {recipeEnergy} from '../web/core/food.js';
import {sustainableCooking} from '../web/core/team-cooking.js';
import {evaluateTeam,recommendTeams} from '../web/core/team.js';
import {production,skillEffect} from '../web/core/math.js';
import {activeTeamRules,normalizeTeamRules,teamEventSettings,describeTeamEffects} from '../web/core/team-event-rules.js';

const juice='STALWART_VEGETABLE_JUICE';
const holidayRule={
  id:'holiday',label:'佳节',islands:['greengrass','greengrass-ex'],
  periods:[{startsAt:'2026-12-21T04:00',endsAt:'2026-12-28T03:59',timeBasis:'local'}]
};
const holidayHelpers={...holidayRule,pokemonType:'ice',modifiers:[
  {type:'ingredientBonus',value:1},{type:'skillTriggerMultiplier',value:1.25},{type:'skillLevelBonus',value:3}
]};
const holidayField={...holidayRule,scope:'field',modifiers:[
  {type:'favoriteBerry',value:'rawst'},{type:'shardMultiplier',value:2}
]};
function holidayFeed(...extra){
  return {enabled:true,events:[{teamRules:normalizeTeamRules([holidayHelpers,holidayField,...extra])}]};
}
test('holiday follows local game days, type and island, with two player-selected berries',()=>{
  const feed=holidayFeed(),at=new Date(2026,11,21,4);
  const before=activeTeamRules(feed,'greengrass',new Date(2026,11,21,3,59,59));
  const active=activeTeamRules(feed,'greengrass',at);
  assert.deepEqual(before.effects,{});
  assert.deepEqual(activeTeamRules(feed,'snowdrop',at).effects,{});
  assert.deepEqual(activeTeamRules({...feed,enabled:false},'greengrass',at).effects,{});
  assert.deepEqual(activeTeamRules(feed,'greengrass-ex',new Date(2026,11,28,3,59,59,999)),active);
  assert.deepEqual(activeTeamRules(feed,'greengrass',new Date(2026,11,28,4)).effects,{});
  const base={favorites:['oran','leppa'],expert:{mainBerry:'oran',mainSpeed:0.9,offSpeed:1.15}};
  const settings=teamEventSettings(base,active);
  assert.deepEqual(settings.favorites,['oran','leppa','rawst']);
  assert.equal(settings.expert.mainBerry,'oran');
  assert.deepEqual(base.favorites,['oran','leppa']);
  assert.deepEqual(teamEventSettings(base,active,false).favorites,['rawst']);
  assert.equal(teamEventSettings(base,active,false).expert.mainBerry,null);
  assert.deepEqual(teamEventSettings({favorites:['wiki','chesto','pecha']},active).favorites,['rawst']);
  const notice=describeTeamEffects(active.effects,catalog);
  assert.match(notice,/冰属性/);
  assert.match(notice,/莓莓果/);
  const explicit=activeTeamRules(holidayFeed({...holidayField,islands:['greengrass-ex'],
    modifiers:[{type:'mainBerry',value:'rawst'}]}),'greengrass-ex',at);
  assert.equal(teamEventSettings(base,explicit).expert.mainBerry,'rawst');
});

test('ice bonuses count food drops before inventory saturation and cap skill level without mutating a partner',()=>{
  const active=activeTeamRules(holidayFeed(),'greengrass',new Date(2026,11,23,12));
  const settings=teamEventSettings({favorites:[]},active);
  const members=['365','460','471'].map(id=>profile(id,{carry:200,level:30,skillLevel:6}));
  const original=structuredClone(members);
  for (const mon of members) {
    const plain=production(catalog,mon),boosted=production(catalog,mon,settings);
    const total=r=>Object.values(r.ingredients).reduce((a,n)=>a+n,0);
    close(assert,total(boosted)-total(plain),plain.helpsPerDay*plain.rates.ingredient);
    close(assert,boosted.rates.skill,plain.rates.skill*1.25);
    assert.deepEqual(boosted.effect,skillEffect(catalog,{...mon,skillLevel:8}));
    assert.ok(boosted.berryEnergy>plain.berryEnergy);
    const smallBag={...mon,carry:5};
    assert.ok(production(catalog,smallBag,settings).productiveFraction<production(catalog,smallBag).productiveFraction);
  }
  const fire=profile('6');
  assert.deepEqual(production(catalog,fire,settings),production(catalog,fire));
  assert.deepEqual(members,original);
});

test('type and specialty bonuses take the largest applicable value for each helper',()=>{
  const feed=holidayFeed({...holidayRule,specialties:['Skills','All'],modifiers:[
    {type:'skillTriggerMultiplier',value:1.5},{type:'skillLevelBonus',value:2}
  ]});
  const activity=activeTeamRules(feed,'greengrass',new Date(2026,11,25,12));
  const settings=teamEventSettings({favorites:[],basePot:51},activity);
  const ice=profile('471',{skillLevel:1}),other=profile('181',{skillLevel:1});
  const boosted=production(catalog,ice,settings);
  close(assert,boosted.rates.skill,production(catalog,ice).rates.skill*1.5);
  assert.deepEqual(boosted.effect,skillEffect(catalog,{...ice,skillLevel:4}));
  assert.deepEqual(production(catalog,other,settings).effect,skillEffect(catalog,{...other,skillLevel:3}));
  const profiles=[ice,other,profile('6'),profile('460'),profile('365'),profile('3')];
  const report=recommendTeams(catalog,{profiles,currentTeam:profiles.slice(0,5).map(p=>p.id),settings});
  close(assert,report.baseline.score,evaluateTeam(catalog,profiles.slice(0,5),settings,'curry').score);
  for(const team of report.teams){
    const exact=evaluateTeam(catalog,profiles.filter(p=>team.ids.includes(p.id)),settings,'curry');
    close(assert,team.delta,exact.score-report.baseline.score);
  }
});

test('unsupported scopes and values cannot broaden a bonus',()=>{
  for(const bad of [
    {...holidayHelpers,pokemonType:'future'},
    {...holidayHelpers,pokemonType:'ice',specialties:['All']},
    {...holidayHelpers,islands:['made-up']},
    {...holidayField,modifiers:[{type:'favoriteBerry',value:'invalid'},{type:'skillLevelBonus',value:7}]},
    {...holidayHelpers,modifiers:[{type:'ingredientBonus',value:1.25},{type:'skillTriggerMultiplier',value:90}]}
  ])assert.deepEqual(normalizeTeamRules([bad]),[]);
});

test('specialty events affect estimated carry, berries and foods without counting random skill items as stable supply',()=>{
  const settings={teamEventEffects:{
    Berries:{carryMultiplier:1.5,berryBonus:1},
    Ingredients:{carryBonus:10,ingredientBonus:1,extraIngredient:{nut:1}},
    field:{skillIngredientMultiplier:1.5}
  }};
  const berry=profile('365',{carry:null}),base=production(catalog,berry),event=production(catalog,berry,settings);
  assert.equal(event.carry,Math.ceil(base.carry*1.5));
  assert.equal(event.rates.berryCount,base.rates.berryCount+1);
  const food=profile('9',{carry:null}),regular=production(catalog,food),boosted=production(catalog,food,settings);
  assert.equal(boosted.carry,regular.carry+10);
  close(assert,boosted.ingredients.nut,boosted.helpsPerDay*boosted.productiveFraction*boosted.rates.ingredient);
  assert.equal(production(catalog,{...food,carry:31},settings).carry,31);
  assert.equal(boosted.effect.amount,regular.effect.amount*1.5);
  assert.deepEqual(boosted.ingredients,production(catalog,food,{teamEventEffects:{Ingredients:settings.teamEventEffects.Ingredients}}).ingredients);
});

test('team meals use the event pot and distinguish recipe energy from extra ingredients',()=>{
  const c=smallCatalog();
  const settings={basePot:2,goodCamp:true,teamEventEffects:{field:{
    potMultiplier:2,potBonus:2,cookingMultiplier:1.25,
    recipeIngredientMultiplier:{milk:1.5},fillerIngredientMultiplier:{apple:1.5}
  }}};
  const plan=sustainableCooking(c,{apple:3,milk:1},settings,'all','APPLE_MILK');
  assert.equal(plan.capacity,9);
  close(assert,plan.targetMeals,1);
  close(assert,plan.energy,(recipeEnergy(c,c.recipes.get('APPLE_MILK'))*1.5+c.ingredients.get('apple').energy*1.5)*1.25);
});
test('skill week boosts eligible helpers before daily triggers are estimated and caps the skill effect',()=>{
  const skill=profile('181',{skillLevel:5}),food=profile('6'),all=profile('491',{skillLevel:2});
  const event={skillTriggerMultiplier:1.5,skillLevelBonus:3};
  const settings={teamEventEffects:{Skills:event,All:event}};
  const before=structuredClone([skill,food,all]);
  for(const p of [skill,all]){
    const plain=production(catalog,p),active=production(catalog,p,settings);
    close(assert,active.rates.skill,Math.min(1,plain.rates.skill*1.5));
    assert.ok(active.triggers>plain.triggers);
    assert.deepEqual(active.effect,skillEffect(catalog,{...p,skillLevel:p.skillLevel+3}));
  }
  const boosted=production(catalog,skill,settings);
  const table=catalog.data.mainSkills[catalog.pokemon.get(skill.speciesId).mainSkill].values;
  assert.equal(boosted.effect.amount,table.at(-1));
  assert.deepEqual(production(catalog,food,settings),production(catalog,food));
  assert.deepEqual([skill,food,all],before);
});

test('team comparison and recommended candidates both use skill week settings',()=>{
  const profiles=['181','26','6','9','3','282'].map(id=>profile(id));
  const currentTeam=profiles.slice(0,5).map(p=>p.id),args={profiles,currentTeam,type:'curry',settings:{basePot:51}};
  const regular=recommendTeams(catalog,args);
  const bonus={skillTriggerMultiplier:1.5,skillLevelBonus:3};
  const settings={...args.settings,teamEventEffects:{Skills:bonus,All:bonus}};
  const activity=recommendTeams(catalog,{...args,settings});
  assert.ok(activity.baseline.skillEnergy>regular.baseline.skillEnergy);
  for(const team of activity.teams){
    const expected=evaluateTeam(catalog,team.ids.map(id=>profiles.find(p=>p.id===id)),settings,'curry');
    close(assert,team.score,expected.score);
    close(assert,team.delta,expected.score-activity.baseline.score);
  }
});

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
test('a target exceeding the ordinary pot does not skew the team shortlist',()=>{
  const profiles=Array.from({length:12},(_,i)=>profile(['9','6','3','26','282','113'][i%6],{id:'owned-'+i}));
  const targetId='TEATIME_CORN_SCONES',recipe=catalog.recipes.get(targetId);
  const args={profiles,currentTeam:profiles.slice(0,5).map(p=>p.id),settings:{basePot:15,skillBonus:200,sunday:true},type:'dessert'};
  const normal=recommendTeams(catalog,args),requested=recommendTeams(catalog,{...args,targetId});
  const legacy=recommendTeams(catalog,{...args,targetId,settings:{...args.settings,teamMode:'berries'}});
  assert.deepEqual(legacy.blockedTarget,requested.blockedTarget);
  assert.deepEqual(legacy.teams,requested.teams);
  assert.deepEqual(requested.blockedTarget,{name:recipe.name,required:recipe.quantity,capacity:15});
  assert.deepEqual(requested.teams,normal.teams);
});
test('daily servings exclude a recipe whose exact main ingredients make another dish',()=>{
  const selected='HEARTY_CHEESEBURGER_CURRY',winner='BEANBURGER_CURRY';
  const settings={basePot:30,recipeLevels:{[winner]:70}};
  const plan=sustainableCooking(catalog,{milk:24,sausage:24},settings,'curry',selected);
  assert.equal(plan.targetMeals,0);
  assert.ok(plan.meals.some(meal=>meal.id===winner));
  assert.ok(plan.meals.every(meal=>meal.id!==selected));
});
