import test from 'node:test';
import assert from 'node:assert/strict';
import { catalog,example,MemoryStorage } from './helpers.mjs';
import { Store,initialState,validateState } from '../web/core/storage.js';
import { planMeal } from '../web/core/food.js';
const create=()=>new Store(catalog,new MemoryStorage());
test('temporary grading does not save; saving creates distinct individuals and survives reload',async()=>{
  const store=create();assert.equal(store.load().profiles.length,0);
  let s=await store.saveProfile(0,example);const first=s.profiles[0].id;
  s=await store.saveProfile(s.revision,example);assert.equal(s.profiles.length,2);assert.notEqual(first,s.profiles[1].id);
  s=await store.saveProfile(s.revision,{...s.profiles[0],nickname:'甲'});assert.equal(s.profiles.length,2);assert.equal(store.load().profiles[0].nickname,'甲');
});
test('batch import appends distinct Pokemon in one revision and retries do not create duplicates',async()=>{
  const store=create();
  const before=await store.saveProfile(0,example);
  assert.throws(()=>store.applyPokemonBatch(before.revision,[example,{speciesId:'unknown'}]));
  assert.deepEqual(store.load(),before);
  const saved=await store.applyPokemonBatch(before.revision,[example,example],'box-import');
  assert.equal(saved.revision,before.revision+1);
  assert.equal(new Set(saved.profiles.map(p=>p.id)).size,3);
  assert.deepEqual(saved.profiles[0],before.profiles[0]);
  assert.deepEqual(await store.applyPokemonBatch(saved.revision,[example],'box-import'),saved);
});
test('bag confirmation updates seen counts, is idempotent and preserves absent foods',async()=>{
  const store=create();let s=await store.applyInventory(0,[{id:'tail',quantity:4},{id:'milk',quantity:30}],'first');
  s=await store.applyInventory(s.revision,[{id:'milk',quantity:25}],'second');assert.equal(s.inventory.tail,4);assert.equal(s.inventory.milk,25);
  const repeated=await store.applyInventory(s.revision,[{id:'milk',quantity:99}],'second');assert.equal(repeated.revision,s.revision);assert.equal(repeated.inventory.milk,25);
  await assert.rejects(()=>store.applyInventory(s.revision,[{id:'milk',quantity:-1}]));
});
test('a confirmed screenshot replaces all bag counts and cannot erase later edits when retried',async()=>{
  const store=create();
  const before=await store.mutate(0,s=>{s.inventory={apple:30,tail:8};s.minimum.tail=3;});
  const items=[{id:'apple',quantity:18},{id:'ginger',quantity:11}];
  await assert.rejects(()=>store.applyInventory(before.revision,[...items,{id:'milk',quantity:-1}],'bad',{replace:true}));
  assert.deepEqual(store.load(),before);
  const imported=await store.applyInventory(before.revision,items,'screenshot',{replace:true});
  assert.deepEqual(imported.inventory,{apple:18,ginger:11});
  assert.deepEqual(imported.minimum,before.minimum);
  const edited=await store.mutate(imported.revision,s=>s.inventory.tail=6);
  const repeated=await store.applyInventory(edited.revision,items,'screenshot',{replace:true});
  assert.deepEqual(repeated,edited);
});
test('recipe imports change only selected levels and preserve stock, week type and other recipes',async()=>{
  const store=create();let s=await store.mutate(0,s=>{s.inventory={apple:25};s.settings.recipeLevels={WARM_MOOMOO_MILK:5,FANCY_APPLE_JUICE:31};});
  const inventory=structuredClone(s.inventory),type=s.dishType;
  s=await store.applyRecipeLevels(s.revision,[{id:'WARM_MOOMOO_MILK',level:23},{id:'CRAFT_SODA_POP',level:20}],'recipe-import');
  assert.equal(s.settings.recipeLevels.WARM_MOOMOO_MILK,23);assert.equal(s.settings.recipeLevels.CRAFT_SODA_POP,20);assert.equal(s.settings.recipeLevels.FANCY_APPLE_JUICE,31);
  assert.deepEqual(s.inventory,inventory);assert.equal(s.dishType,type);
  const repeated=await store.applyRecipeLevels(s.revision,[{id:'WARM_MOOMOO_MILK',level:70}],'recipe-import');
  assert.equal(repeated.revision,s.revision);assert.equal(store.load().settings.recipeLevels.WARM_MOOMOO_MILK,23);
  s=await store.applyRecipeLevels(s.revision,[{id:'WARM_MOOMOO_MILK',level:1}],'reset-level');
  assert.equal(s.settings.recipeLevels.WARM_MOOMOO_MILK,undefined);
});
test('invalid recipe imports are atomic and cannot replace an existing level',async()=>{
  const store=create();let s=await store.applyRecipeLevels(0,[{id:'WARM_MOOMOO_MILK',level:23}],'valid');
  for(const items of [[{id:'WARM_MOOMOO_MILK',level:30},{id:'CRAFT_SODA_POP',level:999}], [{id:'unknown',level:10}], [{id:'WARM_MOOMOO_MILK',level:10},{id:'WARM_MOOMOO_MILK',level:20}], []]){
    await assert.rejects(()=>store.applyRecipeLevels(s.revision,items,'invalid'));
    assert.deepEqual(store.load(),s);
  }
});
test('cooking consumes one plan and resets single-meal expansion without affecting the box',async()=>{
  const store=create();let s=await store.mutate(0,s=>{s.inventory={apple:14,tail:4};s.plans=[{id:'plan',recipeId:'FANCY_APPLE_CURRY',servings:2}];s.settings.actualPot=7;s.settings.skillBonus=27;});
  const meal=planMeal(catalog,{inventory:s.inventory,recipeId:'FANCY_APPLE_CURRY',plans:s.plans,currentPlanId:'plan',settings:s.settings});
  s=await store.confirmMeal(s.revision,meal);assert.equal(s.inventory.apple,7);assert.equal(s.plans[0].servings,1);assert.equal(s.settings.actualPot,null);assert.equal(s.settings.skillBonus,0);
  s=await store.saveProfile(s.revision,{...example,nickname:'做饭后保存'});
  assert.equal(s.profiles.length,1);assert.equal(s.inventory.apple,7);assert.equal(s.plans[0].servings,1);assert.equal(s.meals.length,1);
});
test('stale meal calculation and changed inventory cannot overwrite newer state',async()=>{
  const store=create();let s=await store.applyInventory(0,[{id:'apple',quantity:20}]);
  const meal=planMeal(catalog,{inventory:s.inventory,recipeId:'FANCY_APPLE_CURRY',settings:{actualPot:7}}),revision=s.revision;
  s=await store.applyInventory(revision,[{id:'apple',quantity:19}]);await assert.rejects(()=>store.confirmMeal(revision,meal),/更新/);
  s=await store.confirmMeal(s.revision,meal);s=await store.applyInventory(s.revision,[{id:'apple',quantity:8}]);
  assert.equal(store.load().inventory.apple,8);
});
test('backup rejects invalid data before replacement and imported receipts are never trusted',async()=>{
  const store=create();let s=await store.saveProfile(0,example);
  const invalid=initialState();invalid.inventory.tail=-1;
  assert.throws(()=>validateState(catalog,invalid));assert.throws(()=>store.importBackup(s.revision,invalid));assert.equal(store.load().profiles.length,1);
  const backup=structuredClone(s);backup.meals=[{id:'forged'}];s=await store.importBackup(s.revision,backup);assert.deepEqual(s.meals,[]);
  const duplicates=structuredClone(s);duplicates.profiles.push(duplicates.profiles[0]);assert.throws(()=>validateState(catalog,duplicates),/重复/);
  const plans=structuredClone(s);plans.plans=[{id:'same',recipeId:'FANCY_APPLE_CURRY',servings:1},{id:'same',recipeId:'FANCY_APPLE_CURRY',servings:1}];assert.throws(()=>validateState(catalog,plans),/编号重复/);
});
test('storage failure and invalid JSON preserve original bytes without silently resetting data',async()=>{
  const memory=new MemoryStorage(),store=new Store(catalog,memory);memory.setItem(store.key,'broken json');assert.throws(()=>store.load(),/本机存档格式异常/);assert.equal(memory.getItem(store.key),'broken json');
  const broken=new Store(catalog,{getItem:()=>null,setItem:()=>{throw new Error('quota');}});await assert.rejects(()=>broken.saveProfile(0,example),/保存失败/);
});
