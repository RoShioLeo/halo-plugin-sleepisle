import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { catalog,example } from './helpers.mjs';
import { normalizeBag,normalizePokemon,confirmedBagItems,normalizeRecipeLevels,confirmedRecipeLevels } from '../web/core/recognition.js';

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
