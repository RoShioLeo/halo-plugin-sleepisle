import test from 'node:test';
import assert from 'node:assert/strict';
import {catalog,profile} from './helpers.mjs';
import {EVOLUTION_TARGETS} from '../web/core/evolution-data.js';
import {evolutionTargets,evolveProfile,evolutionComparison} from '../web/core/evolution.js';
import {frequency,carryCapacity} from '../web/core/math.js';

test('lineages preserve regional and size forms, branch correctly, and exclude costumes and final stages',()=>{
  const ids=id=>evolutionTargets(catalog,{speciesId:id}).map(s=>s.id);
  assert.deepEqual(ids('7'),['8','9']);
  assert.deepEqual(ids('37-alola'),['38-alola']);
  assert.deepEqual(ids('194-paldea'),['980-paldea']);
  assert.deepEqual(ids('710-small'),['711-small']);
  assert.deepEqual(ids('281'),['282','475']);
  assert.equal(ids('133').length,8);
  assert.deepEqual(ids('25-holiday'),[]);assert.deepEqual(ids('9'),[]);
  assert.throws(()=>evolveProfile(catalog,profile('134'),'135'),/不是/);
});

test('Toxel branches use the nature of the individual; unknown nature never assumes a branch',()=>{
  assert.deepEqual(evolutionTargets(catalog,{speciesId:'848',nature:'Hardy'}).map(s=>s.id),['849-amped']);
  assert.deepEqual(evolutionTargets(catalog,{speciesId:'848',nature:'Serious'}).map(s=>s.id),['849-lowkey']);
  assert.equal(evolutionTargets(catalog,{speciesId:'848'}).length,2);
});

test('evolution preserves input and routes, changes species parameters and only adds future skill levels',()=>{
  const p=profile('7',{skillLevel:3,carry:30,observedFrequency:2000}),before=structuredClone(p);
  const evolved=evolveProfile(catalog,p,'9'),source=catalog.pokemon.get('7'),target=catalog.pokemon.get('9');
  assert.deepEqual(p,before);assert.deepEqual(evolved.subskills,p.subskills);assert.deepEqual(evolved.ingredients,p.ingredients);
  assert.equal(evolved.level,p.level);assert.equal(evolved.nature,p.nature);assert.equal(evolved.id,p.id);
  assert.equal(evolved.skillLevel,5);assert.equal(evolved.observedFrequency,null);
  assert.equal(evolved.carry,30+target.carry-source.carry+10);
  const maxed=evolveProfile(catalog,profile('133',{skillLevel:8}),'134');assert.equal(maxed.skillLevel,7);
  const changedSkill=evolveProfile(catalog,profile('133',{skillLevel:3}),'196');
  assert.notEqual(catalog.pokemon.get('133').mainSkill,catalog.pokemon.get('196').mainSkill);assert.equal(changedSkill.skillLevel,4);
});

test('the evolved form loses unevolved ribbon speed while retaining ribbon carry and inferred evolution carry',()=>{
  const p=profile('288',{ribbon:4,carry:null}),evolved=evolveProfile(catalog,p,'289');
  assert.equal(evolved.ribbon,4);assert.equal(evolved.carry,null);
  assert.equal(frequency(catalog,evolved),frequency(catalog,{...evolved,ribbon:0}));
  assert.ok(frequency(catalog,p)<frequency(catalog,{...p,ribbon:0}));
  assert.ok(frequency(catalog,evolved)>frequency(catalog,p)); // Slaking is not automatically faster.
  assert.equal(carryCapacity(catalog,evolved),catalog.pokemon.get('289').carry+10+8+0);
});

test('incomplete inputs stay incomplete; preview never fills unknown bonuses or changes current records',()=>{
  const p=catalog.profile({speciesId:'7',level:1}),before=structuredClone(p);
  const list=evolutionComparison(catalog,p,{goodCamp:true});
  assert.equal(list.length,3);assert.deepEqual(p,before);
  assert.ok(list.every(x=>!x.report.available&&x.ingredients===null&&x.frequency===null));
  assert.ok(list.every(x=>x.profile.skillLevel===null&&x.profile.nature===null));
});

test('every available evolution accepts all source ingredient choices, with the target slot quantities',()=>{
  for(const sourceId of Object.keys(EVOLUTION_TARGETS)){
    const source=catalog.pokemon.get(sourceId);if(!source?.available)continue;
    const p=profile(sourceId,{carry:null});
    for(const target of evolutionTargets(catalog,p)){
      for(let i=0;i<3;i++)for(const choice of source.ingredientOptions[i])assert.ok(target.ingredientOptions[i].some(x=>x.id===choice.id),sourceId+' → '+target.id+' slot '+i);
      const projected=evolveProfile(catalog,p,target.id);
      for(const slot of catalog.ingredientSlots(projected))if(slot.id)assert.equal(slot.count,target.ingredientOptions[slot.slot-1].find(x=>x.id===slot.id).count);
    }
  }
});

test('a derived carry preview is not rejected or clamped by the manual-entry limit',()=>{
  const p=profile('7',{carry:200}),evolved=evolveProfile(catalog,p,'9');
  assert.ok(evolved.carry>200);assert.equal(p.carry,200);
});
