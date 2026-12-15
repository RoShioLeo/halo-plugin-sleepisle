import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { catalog,example,profile,close } from './helpers.mjs';
import { grade,frequency,effects,production,skillEffect,berryEnergy,carryCapacity,profileAtLevel,berriesPerHelp,rates } from '../web/core/math.js';
import { planMeal,bestMeal,potCapacity,reserveInventory,recipeEnergy } from '../web/core/food.js';
import { recommendTeams,evaluateTeam } from '../web/core/team.js';
import { mainSkillDetails,berryDetails } from '../web/core/pokemon-details.js';
import { normalizePokemon } from '../web/core/recognition.js';

test('pinned catalog contains valid species slots, recipe totals and source provenance',()=>{
  assert.equal(catalog.pokemon.size,258);assert.equal(catalog.ingredients.size,20);assert.equal(catalog.recipes.size,81);
  assert.equal(catalog.data.deferredDiscrepancies.length,4);
  for(const s of catalog.pokemon.values())for(const slot of s.ingredientOptions)for(const x of slot){assert.ok(catalog.ingredients.has(x.id));assert.ok(x.count>0);}
  for(const r of catalog.recipes.values()){
    assert.equal(r.ingredients.reduce((a,x)=>a+x.quantity,0),r.quantity);
    assert.equal(recipeEnergy(catalog,r,1),r.baseEnergy);
    assert.ok(r.image&&fs.existsSync(new URL('../web/'+r.image,import.meta.url)),r.id+' image missing');
  }
});
test('Hisuian Growlithe and Arcanine resolve from game names and provide production data',()=>{
  for(const [id,name,localized,interval] of [
    ['58-hisui','卡蒂狗','卡蒂狗（洗翠的樣子）',4400],
    ['59-hisui','风速狗','風速狗（洗翠的樣子）',2600]
  ]){
    const species=catalog.pokemon.get(id);
    assert.equal(species.available,true);
    assert.equal(species.frequency,interval);
    assert.equal(catalog.single('pokemon',name)?.id,id.split('-')[0]);
    assert.equal(normalizePokemon(catalog,{speciesName:localized}).profile.speciesId,id);
    for(const asset of [species.image,species.shinyImage])assert.ok(asset&&fs.existsSync(new URL('../web/'+asset,import.meta.url)));
    const p=profile(id,{ingredients:['herb','mushroom','ginger'],level:60,skillLevel:7});
    assert.equal(production(catalog,p).available,true);
    const skill=mainSkillDetails(catalog,p);
    assert.equal(skill.name,'帮手照应S');
    assert.match(skill.description,/帮忙 7 次/);
    assert.match(skill.description,/额外发动 1 次主技能/);
  }
});
test('full Blastoise screenshot: interval, locked slots and skill level are independent',()=>{
  assert.equal(frequency(catalog,example),2160);
  close(assert,grade(catalog,example,40).score,85.64814814814815);
  assert.equal(skillEffect(catalog,example).amount,11);
  assert.deepEqual(catalog.ingredientSlots(example).map(x=>[x.id,x.count,x.active]),[['milk',2,true],['cacao',3,true],['cacao',5,false]]);
  assert.equal(effects(catalog,example.subskills,40).speed,.07);
  close(assert,effects(catalog,example.subskills,50).speed,.21);
  const now=production(catalog,example),future=production(catalog,{...example,level:60});
  assert.ok(now.available&&future.available);assert.ok(future.ingredients.cacao>now.ingredients.cacao);
  close(assert,now.rates.skill,.0168);
});

test('displayed main skill amounts follow the entered level and preserve missing or out-of-range values',()=>{
  const at=skillLevel=>mainSkillDetails(catalog,{...example,skillLevel});
  assert.match(at(1).description,/6 个食材/);assert.match(at(3).description,/11 个食材/);assert.match(at(7).description,/24 个食材/);
  assert.equal(at(null).description,'随机获得食材。');assert.equal(at(null).valueText,'');assert.match(at(8).levelNote,/Lv.7/);assert.equal(at(8).description,'随机获得食材。');
  assert.equal(at(3).icon,'img/mainskill/ingredients.png');assert.match(at(3).detail,/3种/);
});

test('random and conditional skill descriptions do not present expected values as fixed rewards',()=>{
  const skill=id=>{const species=[...catalog.pokemon.values()].find(s=>s.mainSkill===id);assert.ok(species,id);return mainSkillDetails(catalog,{speciesId:species.id,skillLevel:1});};
  const random=skill('Charge Strength S (Random)');
  assert.match(random.description,/平均.*500/);
  assert.equal(random.detail,'每次增加 200～800 点能量。');
  assert.equal(skill('Dream Shard Magnet S (Random)').detail,'每次获得 120～480 个梦之碎片。');
  assert.doesNotMatch(random.detail,/营地加成/);
  assert.equal(skill('Charge Strength S').detail,'');
  assert.equal(skill('Charge Strength M').detail,'');
  const stockpile=skill('Charge Strength S (Stockpile)');assert.match(stockpile.description,/蓄积/);assert.equal(stockpile.valueText,'');assert.doesNotMatch(stockpile.description,/644/);
  const draw=skill('Ingredient Draw S');assert.match(draw.description,/特定食材/);assert.equal(draw.valueText,'');assert.doesNotMatch(draw.description,/\$t\(|<ingredients/);
  const copy=skill('Skill Copy (Transform)');assert.match(copy.description,/复制/);assert.equal(copy.icon,'img/mainskill/copy.png');
  assert.match(skill('Cooking Power-Up S').detail,/最多增加 200 个锅位/);
});

test('visible berry quantities share the production formula and respect locked or unknown subskills',()=>{
  const pikachu=profile('25',{level:9,subskills:['Berry Finding S',null,null,null,null]});
  assert.equal(berryDetails(catalog,pikachu).quantity,2);
  const unlocked={...pikachu,level:10};assert.equal(berryDetails(catalog,unlocked).quantity,3);assert.equal(berriesPerHelp(catalog,unlocked),rates(catalog,unlocked).berryCount);
  const future=profile('9',{level:49,subskills:['Helping Speed S','Ingredient Finder M','Berry Finding S',null,null]});
  assert.equal(berryDetails(catalog,future).quantity,1);assert.equal(berryDetails(catalog,{...future,level:50}).quantity,2);
  assert.equal(berryDetails(catalog,profile('9',{level:1,subskills:[null,null,null,null,null]})).quantity,1);
  assert.equal(berryDetails(catalog,profile('9',{level:10,subskills:[null,null,null,null,null]})).quantity,null);
  assert.equal(berryDetails(catalog,{...pikachu,level:null}).quantity,null);
});
test('only deterministic food slots are filled, including locked slots; explicit choices remain validated',()=>{
  for(const s of catalog.pokemon.values()){
    const p=catalog.profile({speciesId:s.id});
    assert.deepEqual(p.ingredients,s.ingredientOptions.map(options=>options.length===1?options[0].id:null),s.id);
  }
  assert.deepEqual(catalog.profile({speciesId:'9',ingredients:[null,'cacao',null]}).ingredients,['milk','cacao',null]);
  assert.throws(()=>catalog.profile({speciesId:'9',ingredients:['tail',null,null]}));
});
test('level previews recalculate every production metric and food unlock without changing the actual individual',()=>{
  const saved=structuredClone(example),projected=profileAtLevel(catalog,example,80);
  assert.equal(projected.level,80);assert.equal(projected.carry,51);assert.equal(projected.skillLevel,3);
  assert.notEqual(projected.subskills,example.subskills);assert.notEqual(projected.ingredients,example.ingredients);
  const current=production(catalog,example),future=production(catalog,projected);
  assert.ok(current.available&&future.available);
  assert.ok(future.rates.frequency<current.rates.frequency);assert.ok(future.ingredients.cacao>current.ingredients.cacao);
  assert.ok(future.berryEnergy>current.berryEnergy);assert.notEqual(future.triggers,current.triggers);
  const ditto=profile('132',{level:30,ingredients:['oil','leek','tail']});
  assert.equal(production(catalog,ditto).ingredients.tail,undefined);
  assert.ok(production(catalog,profileAtLevel(catalog,ditto,60)).ingredients.tail>0);
  assert.deepEqual(example,saved);
});
test('previews adjust skill and inventory unlock differences while preserving missing inputs',()=>{
  const p=profile('25',{level:30,skillLevel:3,carry:30,observedFrequency:3000,
    subskills:['Helping Speed S','Skill Trigger M','Skill Level Up M','Inventory Up L','Helping Speed M']});
  const at50=profileAtLevel(catalog,p,50),at70=profileAtLevel(catalog,p,70);
  assert.equal(at50.skillLevel,5);assert.equal(at50.carry,30);assert.equal(at70.skillLevel,5);assert.equal(at70.carry,48);
  assert.equal(at70.observedFrequency,null);assert.equal(profileAtLevel(catalog,p,30).observedFrequency,3000);
  assert.equal(profileAtLevel(catalog,at70,30).skillLevel,3);assert.equal(profileAtLevel(catalog,at70,30).carry,30);
  const unknown=profileAtLevel(catalog,{...p,skillLevel:null},50);
  assert.equal(unknown.skillLevel,null);assert.equal(production(catalog,unknown).available,false);
  const missingFood=profileAtLevel(catalog,{...example,ingredients:['milk','cacao',null]},60);
  assert.equal(missingFood.ingredients[2],null);assert.ok(production(catalog,missingFood).missing.includes('缺少第 3 食材槽'));
  assert.equal(profileAtLevel(catalog,{...p,level:null},70).carry,null);
  assert.equal(p.level,30);assert.equal(p.skillLevel,3);assert.equal(p.carry,30);assert.equal(p.observedFrequency,3000);
});
test('grades choose the specialty, separate exact ingredients and normalize external conditions',()=>{
  for(const [id,primary]of [['25','berry'],['9','ingredient'],['196','skill']]){
    const p=profile(id),g=grade(catalog,p,40);assert.equal(g.primary,primary);assert.equal(g.score,g.scores[primary]);
    for(const value of Object.values(g.scores))assert.ok(value>=0&&value<=100);
    assert.equal(grade(catalog,{...p,ribbon:4,carry:199,ingredients:[null,null,null]},40).score,g.score);
  }
  const berry=profile('25',{nature:'Adamant',subskills:['Berry Finding S','Helping Speed M',null,null,null]});
  assert.equal(grade(catalog,berry,30).score,100);
  assert.ok(grade(catalog,{...berry,subskills:['Ingredient Finder M','Helping Speed M',null,null,null]},30).score<100);
  const skill=profile('196',{subskills:['Skill Trigger M','Helping Speed M',null,null,null]});
  assert.ok(grade(catalog,skill,30).score>grade(catalog,{...skill,subskills:['Ingredient Finder M','Helping Speed M',null,null,null]},30).score);
});
test('missing data remains unknown and future locked skills never affect current production',()=>{
  const partial={...example,ingredients:[null,null,null],subskills:[...example.subskills.slice(0,2),null,null,null]};
  assert.equal(grade(catalog,partial,40).available,true);
  assert.equal(grade(catalog,partial,60).available,false);
  assert.equal(production(catalog,partial).available,false);
  assert.equal(grade(catalog,{...example,nature:null},30).available,false);
  const tail=profile('132',{ingredients:['oil','leek','tail']});
  assert.ok(grade(catalog,tail,40).notes.some(x=>x.includes('尾巴')));
});
test('favorite berries double only the appropriate berry, displayed carry overrides inferred carry',()=>{
  const p=profile('25'),s=catalog.pokemon.get('25');
  assert.equal(berryEnergy(catalog,s,40,[s.berry]),2*berryEnergy(catalog,s,40));
  assert.equal(production(catalog,{...p,carry:33,ribbon:4}).carry,33);
  assert.equal(production(catalog,{...p,carry:null,ribbon:4}).carry,30);
});
test('capacity includes already activated skill and actual capacity overrides modifiers',()=>{
  assert.equal(potCapacity({basePot:57,skillBonus:27,sunday:true,goodCamp:true}).total,212);
  assert.equal(potCapacity({basePot:57,skillBonus:27,sunday:true,goodCamp:true,actualPot:99}).total,99);
  assert.throws(()=>potCapacity({skillBonus:201}));
});

test('carrying display and production share unlocked bonuses and preserve a manual panel value',()=>{
  const p={...example,carry:null,ribbon:3};
  assert.equal(carryCapacity(catalog,p),33);assert.equal(production(catalog,p).carry,33);
  const future={...p,level:80};
  assert.equal(carryCapacity(catalog,future),51);assert.equal(production(catalog,future).carry,51);
  assert.equal(carryCapacity(catalog,future,{goodCamp:true}),62);
  assert.equal(production(catalog,future,{goodCamp:true}).carry,62);
  const expert={expert:{mainBerry:'oran',mainSpeed:.8,offSpeed:1.35,carry:5,bonus:'ingredient'}};
  assert.equal(carryCapacity(catalog,future,expert),56);assert.equal(production(catalog,future,expert).carry,56);
  assert.equal(carryCapacity(catalog,{...future,carry:33},{goodCamp:true}),33);
  assert.equal(carryCapacity(catalog,{...p,level:null}),null);
  assert.equal(carryCapacity(catalog,{...p,level:null,carry:33}),33);
});
test('without opt-in reservations, tails can be optimal filler; with a future dish, current partial stock survives',()=>{
  const inventory={apple:7,tail:4,herb:11,cacao:20};
  const args={inventory,recipeId:'FANCY_APPLE_CURRY',settings:{actualPot:20},avoidOtherRecipes:false};
  const noReserve=planMeal(catalog,args);assert.equal(noReserve.extra.tail,4);assert.equal(noReserve.reserve.enabled,false);
  const plan={id:'tail-plan',recipeId:'GRILLED_TAIL_CURRY',servings:1};
  const protectedMeal=planMeal(catalog,{...args,plans:[plan]});
  assert.ok(protectedMeal.ok);assert.equal(protectedMeal.extra.tail,undefined);assert.equal(protectedMeal.remaining.tail,4);
  assert.equal(protectedMeal.reserve.missing.tail,4);assert.equal(protectedMeal.reserve.missing.herb,14);
  assert.equal(reserveInventory(catalog,inventory,[plan],{tail:2}).target.tail,8);
});
test('main ingredients cannot consume another reservation; selecting its planned serving consumes exactly one',()=>{
  const plans=[{id:'apple-plan',recipeId:'FANCY_APPLE_CURRY',servings:2}];
  const args={inventory:{apple:14},recipeId:'FANCY_APPLE_CURRY',settings:{actualPot:7},plans};
  assert.equal(planMeal(catalog,args).ok,false);
  const meal=planMeal(catalog,{...args,currentPlanId:'apple-plan'});assert.ok(meal.ok);assert.equal(meal.remaining.apple,7);assert.equal(meal.reserve.protected.apple,7);
  assert.throws(()=>planMeal(catalog,{...args,currentPlanId:'not-real'}));
});
test('filler avoids recipes that could win but can complete a lower-strength recipe',()=>{
  const args={inventory:{apple:7,milk:10},recipeId:'FANCY_APPLE_CURRY',settings:{actualPot:17}};
  const safe=planMeal(catalog,args),open=planMeal(catalog,{...args,avoidOtherRecipes:false});
  assert.ok(safe.ok);assert.equal(safe.extra.milk,6);assert.equal(open.extra.milk,10);assert.equal(safe.emptySlots,4);
  const high=planMeal(catalog,{...args,recipeLevel:60});
  assert.equal(high.extraEnergy,open.extraEnergy);assert.ok(high.mainEnergy>safe.mainEnergy);
  const competing={...args,recipeLevel:60,settings:{...args.settings,recipeLevels:{SIMPLE_CHOWDER:70}}};
  assert.equal(planMeal(catalog,competing).extra.milk,6);
  const recommendations=bestMeal(catalog,{inventory:args.inventory,settings:{actualPot:17}},'curry');
  assert.ok(recommendations.length>0);assert.equal(recommendations[0].strength,Math.max(...recommendations.map(x=>x.strength)));
});
test('recipe level bonus uses the integer base strength shown by the game',()=>{
  const recipe=catalog.recipes.get('FANCY_APPLE_JUICE');
  assert.equal(recipeEnergy(catalog,recipe,17),1112);
});
test('meal strength floors the island multiplier after adding fillers',()=>{
  const curry=planMeal(catalog,{inventory:{apple:7,milk:1},recipeId:'FANCY_APPLE_CURRY',settings:{areaBonus:60}});
  assert.equal(curry.mainEnergy,748);
  assert.equal(curry.extraEnergy,98);
  assert.equal(curry.strength,1353);

  const mixed=planMeal(catalog,{inventory:{soy:1},recipeId:'mixed-salad',settings:{areaBonus:15}});
  assert.equal(mixed.strength,115);
});
test('the selected main ingredients can already match a higher-level competing dish',()=>{
  const recipeId='HEARTY_CHEESEBURGER_CURRY',competing='BEANBURGER_CURRY',inventory={milk:8,sausage:8};
  const settings={basePot:30,recipeLevels:{[competing]:70}};
  const meal=planMeal(catalog,{inventory,recipeId,settings});
  assert.equal(meal.ok,false);
  assert.ok(meal.issues[0].includes(catalog.recipes.get(competing).name));
  assert.equal(bestMeal(catalog,{inventory,settings,recipeLevels:settings.recipeLevels},'curry')[0].recipe.id,competing);
  assert.equal(planMeal(catalog,{inventory,recipeId,settings,recipeLevel:60}).ok,true);
});
test('filler result obeys inventory, capacity, reservations and nonnegative counts across representative bags',()=>{
  for(let seed=1;seed<=25;seed++){
    const inventory=Object.fromEntries([...catalog.ingredients.keys()].map((id,i)=>[id,(seed*37+i*17)%45]));inventory.apple=Math.max(7,inventory.apple);
    const meal=planMeal(catalog,{inventory,recipeId:'FANCY_APPLE_CURRY',settings:{actualPot:30+seed},minimum:{tail:4},avoidOtherRecipes:true});
    if(!meal.ok)continue;
    assert.ok(meal.usedQuantity<=meal.capacity.total);
    for(const [id,n]of Object.entries(meal.used)){assert.ok(Number.isInteger(n)&&n>=0&&n<=inventory[id]);assert.ok(meal.remaining[id]>=(meal.reserve.protected[id]||0));}
    for(const r of catalog.recipes.values())if(r.type==='curry'&&recipeEnergy(catalog,r)>=meal.mainEnergy&&!r.ingredients.every(x=>(meal.base[x.id]||0)>=x.quantity))assert.ok(!r.ingredients.every(x=>(meal.used[x.id]||0)>=x.quantity));
  }
});
test('recommendations select distinct owned individuals, preserve locks/excludes and compare actual current team',()=>{
  const profiles=['9','25','113','196','282','132'].map(id=>profile(id));
  const current=profiles.slice(0,5).map(p=>p.id),args={profiles,currentTeam:current,locked:['p-132'],excluded:['p-25'],settings:{basePot:57,favorites:['mago']},type:'dessert'};
  const result=recommendTeams(catalog,args);assert.ok(result.teams.length);
  for(const team of result.teams){assert.equal(team.ids.length,5);assert.equal(new Set(team.ids).size,5);assert.ok(team.ids.includes('p-132'));assert.ok(!team.ids.includes('p-25'));assert.ok(Number.isFinite(team.score));close(assert,team.delta,team.score-result.baseline.score);}
  const expected=evaluateTeam(catalog,profiles.slice(0,5),args.settings,'dessert');close(assert,result.baseline.score,expected.score);
  assert.throws(()=>recommendTeams(catalog,{...args,excluded:['p-132']}));
  const incomplete=recommendTeams(catalog,{...args,locked:[],profiles:[{...profiles[0],ingredients:[null,null,null]}]});
  assert.equal(incomplete.teams.length,0);assert.equal(incomplete.invalid.length,1);
});
