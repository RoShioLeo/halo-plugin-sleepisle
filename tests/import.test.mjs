import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { catalog,example } from './helpers.mjs';
import { normalizeBag,normalizePokemon,confirmedBagItems,normalizeRecipeLevels,confirmedRecipeLevels } from '../web/core/recognition.js';
import { recognizeCapture,recognizePokemonGroup,regroupPokemonBatch } from '../web/core/capture-recognition.js';

test('an explicitly empty screenshot can be reviewed, an inconclusive recognition cannot',()=>{
  assert.deepEqual(normalizeBag(catalog,{items:[],reportedUsed:0}).items,[]);
  assert.throws(()=>normalizeBag(catalog,{items:[]}),/没有返回可核对/);
});
import { Catalog } from '../web/core/catalog.js';
const reference=JSON.parse(fs.readFileSync(new URL('./recognition-reference.json',import.meta.url)));
const recipesReference=JSON.parse(fs.readFileSync(new URL('./recipe-levels-reference.json',import.meta.url)));
const recipeCatalog=new Catalog({...catalog.data,gameDetails:JSON.parse(fs.readFileSync(new URL('../web/data/game-details.json',import.meta.url)))});
const bottom=reference.pokemonDetailBottom.observed;
const rawPokemon={kind:'pokemon',pokemon:{speciesName:bottom.speciesName,level:bottom.currentLevel,
  nature:bottom.nature.rawName,mainSkillLevel:bottom.mainSkill.level,carryLimit:bottom.currentCarryLimit,
  subskills:bottom.subskills.map(x=>({slot:x.slot,name:x.rawName,unlockLevel:x.displayedUnlockLevel,locked:!x.active})),ingredients:[]}};
test('Traditional Chinese bag fixture matches all eleven quantities and independent total',()=>{
  const bag=reference.ingredientBag;
  const result=normalizeBag(catalog,{kind:'inventory',items:bag.visibleEntries.map(x=>({name:x.rawName,quantity:x.quantity})),reportedUsed:245,capacity:360});
  assert.equal(result.sum,245);assert.equal(result.warnings.length,0);assert.equal(result.items.length,11);
  assert.deepEqual(result.items.map(x=>[x.id,x.quantity]),bag.visibleEntries.map(x=>[x.id,x.quantity]));
});
test('a single obscured count in a complete bag is recovered from used stock, not capacity',()=>{
  const entries=reference.ingredientBag.visibleEntries;
  for(const blocked of entries){
    const items=entries.map(x=>({name:x.rawName,quantity:x===blocked?null:x.quantity}));
    const bag=normalizeBag(catalog,{items,complete:true,reportedUsed:245,capacity:360});
    assert.equal(bag.sum,245);
    assert.deepEqual(bag.items.filter(x=>x.inferred).map(x=>[x.id,x.quantity]),[[blocked.id,blocked.quantity]]);
    assert.equal(bag.warnings.length,0);
  }
});
test('a readable overlap wins, and incomplete or contradictory stock stays unresolved',()=>{
  const hidden={name:'milk',quantity:null},apple={name:'apple',quantity:2};
  const raw={items:[hidden,apple],reportedUsed:12,capacity:100,complete:true};
  for(const patch of [{complete:false},{complete:undefined},{reportedUsed:null},{capacity:11},
    {reportedUsed:2},{reportedUsed:1},{items:[hidden,{name:'apple',quantity:null}]},
    {items:[hidden,apple,{name:'apple',quantity:3}]},{items:[hidden,{name:'unknown',quantity:3}]}]){
    const result=normalizeBag(catalog,{...raw,...patch});
    assert.equal(result.items[0].quantity,null);
    assert.throws(()=>confirmedBagItems(catalog,result.items),/手动填写/);
  }
  const visible={name:'milk',quantity:10};
  for(const items of [[hidden,visible,apple],[visible,hidden,apple]]){
    const result=normalizeBag(catalog,{...raw,items});
    assert.equal(result.items.length,2);
    assert.equal(result.items[0].quantity,10);
    assert.ok(!result.items[0].inferred&&!result.items[0].conflict);
  }
});
test('recipe screenshot matches four complete Traditional Chinese names and their Lv labels',()=>{
  const raw={recipes:recipesReference.visibleEntries.map(x=>({name:x.rawName,level:x.level})),warnings:[]};
  const result=normalizeRecipeLevels(recipeCatalog,raw);
  assert.equal(result.kind,'recipes');assert.equal(result.warnings.length,0);
  assert.deepEqual(result.items.map(x=>[x.id,x.level]),recipesReference.visibleEntries.map(x=>[x.id,x.level]));
  const partial=normalizeRecipeLevels(recipeCatalog,{recipes:[...raw.recipes,{name:null,level:23}]});
  assert.equal(partial.items.length,4);assert.ok(partial.warnings.some(x=>x.includes('未显示菜名')));
});
test('recipe overlaps deduplicate exact levels and retain all conflicting levels for selection',()=>{
  const result=normalizeRecipeLevels(recipeCatalog,{recipes:[{name:'哞哞熱鮮奶',level:23},{id:'WARM_MOOMOO_MILK',level:'Lv.23'},{name:'哞哞熱鮮奶',level:24},{name:'哞哞熱鮮奶',level:23}]});
  assert.equal(result.items.length,2);assert.ok(result.items.every(x=>x.conflict));
  assert.throws(()=>confirmedRecipeLevels(recipeCatalog,result.items),/只保留一条/);
  assert.deepEqual(confirmedRecipeLevels(recipeCatalog,result.items.map((x,i)=>({...x,include:i===1}))),[{id:'WARM_MOOMOO_MILK',level:24}]);
});
test('unreadable recipe levels stay unknown and energy or ingredient numbers cannot be imported as levels',()=>{
  const result=normalizeRecipeLevels(recipeCatalog,{recipes:[{name:'特選蘋果汁',level:null},{name:'手製勁爽汽水',level:1457},{name:'未知菜名',level:17}]});
  assert.equal(result.items[0].level,null);assert.equal(result.items[1].level,null);assert.equal(result.items[2].id,null);
  assert.throws(()=>confirmedRecipeLevels(recipeCatalog,[{id:'FANCY_APPLE_JUICE',level:''}]),/识别不清/);
  assert.throws(()=>confirmedRecipeLevels(recipeCatalog,[{id:'FANCY_APPLE_JUICE',level:1112}]),/1–70/);
  assert.throws(()=>confirmedRecipeLevels(recipeCatalog,[{id:'unknown',level:17}]),/菜谱名称/);
  assert.throws(()=>normalizeRecipeLevels(recipeCatalog,{recipes:[{name:null,level:23}]}),/名称可见/);
});
test('bottom-only screenshot fills only the unique species food slot and leaves variable slots unknown',()=>{
  const {profile:p,warnings}=normalizePokemon(catalog,rawPokemon);
  assert.ok(warnings.some(x=>x.includes('未识别完整')));assert.equal(p.speciesId,'9');assert.equal(p.level,40);assert.equal(p.skillLevel,3);
  assert.equal(p.nature,'Naughty');assert.deepEqual(p.subskills,example.subskills);assert.deepEqual(p.ingredients,['milk',null,null]);
});
test('complete screenshot captures icon foods, quantities and locked Lv60 slot as ABB',()=>{
  const full=JSON.parse(fs.readFileSync(new URL('./vision-pokemon.json',import.meta.url)));
  const result=normalizePokemon(catalog,full);assert.equal(result.warnings.length,0);
  assert.deepEqual(result.profile,example);
});
test('overlap is deduplicated, conflicts require a user-selected record, unknown quantities never default to zero',()=>{
  const bag=normalizeBag(catalog,{items:[{name:'甜甜蜜',quantity:10},{name:'honey',quantity:10},{name:'honey',quantity:12},{name:'milk',quantity:null}]});
  assert.equal(bag.items.length,3);assert.equal(bag.items[0].conflict,true);assert.equal(bag.items[2].quantity,null);
  assert.throws(()=>confirmedBagItems(catalog,bag.items));
  assert.deepEqual(confirmedBagItems(catalog,bag.items.map((x,i)=>({...x,include:i===1}))),[{id:'honey',quantity:12}]);
  assert.throws(()=>confirmedBagItems(catalog,[{id:'milk',quantity:''}]));
  assert.throws(()=>confirmedBagItems(catalog,[{id:'milk',quantity:null}]));
  assert.deepEqual(confirmedBagItems(catalog,[{id:'milk',quantity:0}]),[{id:'milk',quantity:0}]);
});
test('multi-image conflicts remain unknown even when a third record repeats one alternative',()=>{
  const raw=structuredClone(rawPokemon);
  raw.pokemon.subskills.push({slot:1,name:'幫忙速度M'},{slot:1,name:'食材機率提升M'});
  raw.pokemon.ingredients=[{slot:2,name:'milk'},{slot:2,name:'cacao'},{slot:2,name:'milk'}];
  const result=normalizePokemon(catalog,raw);
  assert.equal(result.profile.subskills[0],null);assert.equal(result.profile.ingredients[1],null);assert.ok(result.warnings.length>=2);
});
test('unreadable names and mismatched icon quantities produce review warnings; multiple Pokemon are rejected',()=>{
  const raw=structuredClone(rawPokemon);raw.pokemon.ingredients=[{slot:1,name:'milk',quantity:9},{slot:3,name:'tail',quantity:3}];
  const result=normalizePokemon(catalog,raw);assert.ok(result.warnings.length>=2);assert.equal(result.profile.ingredients[0],'milk');assert.equal(result.profile.ingredients[2],null);
  assert.throws(()=>normalizePokemon(catalog,{pokemon:[raw.pokemon,raw.pokemon]}));
  assert.throws(()=>normalizePokemon(catalog,{pokemon:{speciesName:'unknown'}}));
  const bag=normalizeBag(catalog,{items:[{name:'unknown',quantity:10}],reportedUsed:20});assert.equal(bag.items[0].id,null);assert.ok(bag.warnings.length>=2);
});
const pictures=(count,size=1024)=>Array.from({length:count},(_,index)=>({index,file:{name:'photo-'+index,size}}));
const waterBlastoise=JSON.parse(fs.readFileSync(new URL('./vision-pokemon.json',import.meta.url))).pokemon;
test('batch recognition groups upper and lower screenshots by individual and keeps other same-species Pokemon separate',async()=>{
  const result=await recognizeCapture(catalog,'pokemon-batch',pictures(4),{request:async(kind,files)=>{
    assert.equal(kind,'pokemon-batch');assert.equal(files.length,4);
    return {kind,entries:[
      {imageIndices:[3],pokemon:{...waterBlastoise,level:32}},
      {imageIndices:[2,1],pokemon:waterBlastoise},
      {imageIndices:[4],pokemon:null,warnings:['需要核对归属']}
    ]};
  }});
  assert.deepEqual(result.items.map(row=>row.indices),[[0,1],[2],[3]]);
  assert.deepEqual(result.items[0].profile,example);
  assert.equal(result.items[1].profile.level,32);
  assert.equal(result.items[2].include,false);
  assert.equal(result.items[2].error,'需要核对归属');
});
test('manual regrouping can join apart screenshots or split a group without replacing other edits',async()=>{
  const untouched={indices:[2],profile:{...example,nickname:'已修改'}};
  const selected=[0,3];
  const {unchanged,changed}=regroupPokemonBatch([{indices:[0,1]},untouched,{indices:[3]}],selected);
  assert.deepEqual(changed,[[0,3],[1]]);
  assert.equal(unchanged[0],untouched);
  const source=pictures(4);
  const row=await recognizePokemonGroup(catalog,selected.map(index=>source[index]),async(kind,files)=>{
    assert.equal(kind,'pokemon');
    assert.deepEqual(files.map(x=>x.name),['photo-0','photo-3']);
    return {pokemon:waterBlastoise};
  });
  assert.deepEqual(row.indices,selected);assert.equal(row.manual,true);assert.deepEqual(row.profile,example);
});
test('large batches respect both request bounds and preserve successful groups if the quota is reached',async()=>{
  const progress=[];let attempts=0;
  const result=await recognizeCapture(catalog,'pokemon-batch',pictures(8,4*1024*1024),{
    request:async(kind,files)=>{
      attempts++;
      assert.equal(files.length,2);
      if(attempts>1)throw Object.assign(new Error('限额已用完'),{status:429});
      return {kind,entries:[{imageIndices:[1,2],pokemon:waterBlastoise}]};
    },
    progress:done=>progress.push(done)
  });
  assert.equal(attempts,2);
  assert.deepEqual(progress,[2,4,6,8]);assert.equal(result.items.length,7);
  assert.ok(result.items[0].include);
  assert.ok(result.items.slice(1).every(row=>!row.include&&row.error==='限额已用完'));
});
test('share recognition chooses a type, combines bag pages and requires an explicit choice for mixed images',async()=>{
  let count=0;
  const result=await recognizeCapture(catalog,'auto',pictures(7),{request:async(kind,files)=>{
    assert.equal(kind,'auto');assert.ok(files.length<=6);
    return {kind:'inventory',reportedUsed:6,items:[count++?{name:'apple',quantity:2}:{name:'milk',quantity:4}]};
  }});
  assert.equal(result.kind,'inventory');assert.equal(result.sum,6);assert.deepEqual(result.warnings,[]);
  const recipes=await recognizeCapture(recipeCatalog,'auto',pictures(1),{
    request:async()=>({kind:'recipes',recipes:[{name:'哞哞熱鮮奶',level:23}]})
  });
  assert.equal(recipes.items[0].id,'WARM_MOOMOO_MILK');
  await assert.rejects(()=>recognizeCapture(catalog,'auto',pictures(7),{request:async(kind,files)=>
    files.length===6?{kind:'inventory',items:[],reportedUsed:0}:{kind:'unknown'}}),{code:'capture-kind'});
});
