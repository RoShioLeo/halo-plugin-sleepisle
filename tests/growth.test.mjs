import test from 'node:test';
import assert from 'node:assert/strict';
import {catalog,profile} from './helpers.mjs';
import {initialState} from '../web/core/storage.js';
import {levelCost} from '../web/core/level-cost.js';
import {trainingContext} from '../web/core/training-advice.js';
import {growthPlan,growthContext,compareGrowth} from '../web/core/growth.js';
import {growthGroup} from '../web/growth-view.js';

const trainer=(p,options={})=>growthPlan(catalog,p,growthContext(catalog,trainingContext(catalog,{settings:{threshold:75},...options})));
const fire=(subskills,overrides={})=>profile('155',{level:13,nature:'Hardy',carry:null,skillLevel:1,subskills,...overrides});
const late=['Helping Speed M','Helping Speed S','Berry Finding S','Helping Bonus','Inventory Up M'];
const early=['Berry Finding S','Inventory Up S','Dream Shard Bonus','Inventory Up M','Ingredient Finder M'];
const strong=['Ingredient Finder M','Helping Speed S','Helping Speed M','Skill Trigger M','Inventory Up L'];

test('do not discard an early-game underperformer that unlocks Berry Finding S at 50',()=>{
  const p=fire(late),before=structuredClone(p);
  const a=trainer(fire(early)),b=trainer(p);
  assert.equal(a.kind,'early');assert.equal(b.kind,'late');
  assert.ok(a.stages[1].output>b.stages[1].output);
  assert.ok(a.stages[2].output<b.stages[2].output);
  assert.deepEqual(b.stages.map(x=>x.level),[25,30,50,60,70]);
  assert.deepEqual(b.stages.map(x=>x.species.id),['156','157','157','157','157']);
  assert.equal(b.goal,50);assert.equal(Math.round(b.target.ratio*100),58);
  assert.equal(Math.round(b.target.output),20796);
  assert.equal(b.expense.evolutionCandy,120);
  assert.deepEqual(b.expense.items,{});
  assert.deepEqual(p,before);
});
test('a same-berry incumbent yields a projected crossover without vetoing training',()=>{
  const rookie=fire(late);
  const veteran=profile('157',{level:55,nature:'Modest',subskills:['Ingredient Finder S','Ingredient Finder M','Inventory Up L','Skill Trigger S','Skill Trigger M']});
  const team=profile('58',{level:50});
  const result=trainer(rookie,{profiles:[team,veteran,rookie],currentTeam:[team.id,veteran.id]});
  assert.equal(result.peer.profile.id,veteran.id);
  assert.equal(result.peer.level,33);
  assert.equal(result.kind,trainer(rookie).kind);
  assert.equal(trainer(rookie,{profiles:[team],currentTeam:[team.id]}).peer,undefined);
});
test('ingredient spread, target demand, rare slots and dilution are all actionable',()=>{
  const options={nature:'Quiet',level:45,subskills:strong};
  const milk=trainer(profile('9',{...options,ingredients:['milk','milk','cacao']}));
  assert.equal(milk.focus.pattern,'AAB');assert.equal(milk.dilution.level,60);
  assert.ok(milk.dilution.ratio<-.2);assert.notEqual(milk.goal,60);
  const cocoa=profile('9',{...options,ingredients:['milk','cacao','cacao']});
  const choice=trainer(cocoa);
  assert.equal(choice.focus.id,'cacao');assert.equal(choice.focus.pattern,'ABB');
  assert.equal(choice.goal,50);assert.equal(choice.near,true);
  const recipe=[...catalog.recipes.values()].find(r=>r.ingredients.some(i=>i.id==='milk'));
  const stock=Object.fromEntries(recipe.ingredients.map(i=>[i.id,i.quantity]));
  const options2={plans:[{recipeId:recipe.id,servings:1}],inventory:stock};
  assert.equal(trainer(cocoa,options2).gap,null);
  stock.milk--;
  const missing=trainer(cocoa,options2);
  assert.equal(missing.gap.missing,1);assert.equal(missing.focus.id,'milk');
  const tail=trainer(profile('132',{level:37,ingredients:['oil','leek','tail']}));
  assert.equal(tail.kind,'special');assert.equal(tail.goal,60);
  assert.equal(tail.target.ratio,null);
  assert.ok(tail.target.output>0);
});
test('candy prices cross XP brackets and apply nature, species curve and level ceilings',()=>{
  const p=profile('280',{level:10});
  assert.deepEqual(levelCost(catalog,p,30),{candy:273,shards:22688});
  assert.deepEqual(levelCost(catalog,p,10),{candy:0,shards:0});
  assert.ok(levelCost(catalog,{...p,nature:'Timid'},30).candy<273);
  assert.ok(levelCost(catalog,{...p,nature:'Quiet'},30).candy>273);
  const counts=['280','147','243','151'].map(id=>levelCost(catalog,profile(id,{level:10}),70).candy);
  assert.deepEqual(counts,[...new Set(counts)].sort((a,b)=>a-b));
  assert.equal(new Set(counts).size,4);
  assert.equal(levelCost(catalog,p,71),null);
});
test('training priority, list filters and seed advice stay separate from the saved team',()=>{
  const p=fire(late);
  const near=trainer({...p,level:48});
  const done=trainer({...p,level:70,speciesId:'157'});
  const unknown=trainer({...p,nature:null});
  const list=[unknown,trainer(p),done,near].sort(compareGrowth);
  assert.equal(list[0],near);
  assert.deepEqual(growthGroup(list,'near'),[near]);
  assert.ok(growthGroup(list,'done').includes(done));
  assert.equal(unknown.kind,'missing');assert.equal(unknown.expense,null);
  const many=trainer(profile('9',{level:30,nature:'Quiet',subskills:['Ingredient Finder S','Helping Speed S','Inventory Up S',null,null]}),{settings:{threshold:0}});
  assert.match(many.seed.subTip,/随机/);
  const one=trainer(profile('9',{level:20,nature:'Quiet',subskills:['Ingredient Finder S','Helping Speed S','Inventory Up S','Skill Trigger M','Skill Level Up M']}),{settings:{threshold:0}});
  assert.match(one.seed.subTip,/定向/);
  assert.equal(trainer(profile('151')).focus.metric,'all');
});
test('sparse and complete records render for every species and form',()=>{
  const ctx=growthContext(catalog,trainingContext(catalog,initialState()));
  for(const species of catalog.pokemon.values()){
    for(const p of [catalog.profile({speciesId:species.id}),profile(species.id)]){
      const result=growthPlan(catalog,p,ctx);
      assert.ok(result.action&&result.reason,species.name);
      if(!p.level)assert.equal(result.kind,'missing');
      assert.ok(result.stages.every(s=>s.output==null||Number.isFinite(s.output)));
    }
  }
});
