import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {catalog,profile,MemoryStorage} from './helpers.mjs';
import {normalizePokemon} from '../web/core/recognition.js';
import {actualFrequency,frequency,carryCapacity,production} from '../web/core/math.js';
import {changeProfileSpecies,evolveProfile} from '../web/core/evolution.js';
import {initialState,Store,validateState} from '../web/core/storage.js';
import {mergeProfileEdits} from '../web/core/profile-edits.js';
import {AccountStore} from '../web/core/account.js';

const shot=JSON.parse(fs.readFileSync(new URL('./vision-pokemon.json',import.meta.url))).pokemon;
const recognize=fields=>normalizePokemon(catalog,{pokemon:{...shot,...fields}}).profile;
const fields=p=>[p.observedFrequency,p.carry];

test('screenshot values are checked independently against the personal panel',()=>{
  assert.deepEqual(fields(recognize({})),[null,33]);
  assert.deepEqual(fields(recognize({ribbon:3})),[null,null]);
  assert.deepEqual(fields(recognize({frequencySeconds:2161,carryLimit:27})),[2161,null]);
  assert.deepEqual(fields(recognize({frequencySeconds:2159,carryLimit:28})),[2159,28]);
  assert.deepEqual(fields(recognize({level:null})),[2160,33]);
  assert.deepEqual(fields(recognize({nature:null,carryLimit:27})),[2160,null]);
  assert.equal(shot.frequencySeconds,2160);
});

test('matching fields follow changes to level, unlocked skills, ribbon and camp modifiers',()=>{
  const p=recognize({carryLimit:27});
  assert.deepEqual(fields(p),[null,null]);
  assert.equal(actualFrequency(catalog,p),2160);
  const higher=catalog.profile({...p,level:80,ribbon:3});
  assert.ok(actualFrequency(catalog,higher)<2160);
  assert.equal(carryCapacity(catalog,higher),51);
  assert.equal(production(catalog,higher,{goodCamp:true}).carry,62);
  const boosted=profile('7',{ribbon:4,level:40,carry:null,subskills:['Helping Bonus','Inventory Up M']});
  assert.deepEqual(fields(catalog.profile({...boosted,carry:carryCapacity(catalog,boosted),observedFrequency:frequency(catalog,boosted)})),[null,null]);
});

function legacyState(){
  const s=initialState();delete s.panelOverridesVersion;
  s.profiles=[profile('7',{carry:101,observedFrequency:873}),profile('9',{carry:99,observedFrequency:1500})];
  s.currentTeam=s.profiles.map(p=>p.id);s.inventory={milk:27};s.settings.goodCamp=true;
  s.plans=[{id:'test',recipeId:'SIMPLE_CHOWDER',servings:1}];
  return s;
}
test('loading a legacy draft or backup resets both fields once without changing team, food or the original',async()=>{
  const old=legacyState(),raw=JSON.stringify(old);
  const memory=new MemoryStorage();memory.setItem('test',raw);
  const store=new Store(catalog,memory,'test'),loaded=store.load();
  assert.equal(memory.getItem('test'),raw);
  assert.deepEqual(loaded.profiles.map(fields),[[null,null],[null,null]]);
  assert.deepEqual(loaded.currentTeam,old.currentTeam);assert.deepEqual(loaded.inventory,old.inventory);
  assert.deepEqual(loaded.plans,old.plans);assert.equal(loaded.revision,0);
  const restored=await store.importBackup(0,old);assert.deepEqual(restored.profiles,loaded.profiles);
  await store.saveProfile(restored.revision,{...restored.profiles[0],carry:52,observedFrequency:1234});
  assert.deepEqual(fields(store.load().profiles[0]),[1234,52]);
  assert.equal(JSON.parse(memory.getItem('test')).panelOverridesVersion,1);
  assert.throws(()=>validateState(catalog,{...old,panelOverridesVersion:2}),/面板数据版本/);
  assert.equal(JSON.stringify(old),raw);
});

test('account refresh migrates legacy values, then keeps new corrections and batch imports',async()=>{
  let snapshot={accountId:'player',accountName:'test',revision:0,state:legacyState()};
  const transport={read:async()=>structuredClone(snapshot),write:async(id,rev,next)=>{
    assert.equal(id,snapshot.accountId);assert.equal(rev,snapshot.revision);
    snapshot={...snapshot,revision:rev+1,state:{...structuredClone(next),revision:rev+1}};
    return structuredClone(snapshot);
  }};
  const store=new AccountStore(catalog,transport,snapshot);
  assert.deepEqual(store.load().profiles.map(fields),[[null,null],[null,null]]);
  assert.deepEqual(fields(snapshot.state.profiles[0]),[873,101]);
  await store.applyPokemonBatch(0,[recognize({}),recognize({ribbon:3})]);
  assert.equal(snapshot.state.panelOverridesVersion,1);
  assert.deepEqual(snapshot.state.profiles.map(fields),[[null,null],[null,null],[null,33],[null,null]]);
  await store.saveProfile(1,{...store.load().profiles[0],carry:61,observedFrequency:1500});
  assert.deepEqual(fields((await store.refresh()).profiles[0]),[1500,61]);
});

test('editing into an evolved form recalculates the panel on the same team member, without applying preview bonuses',async()=>{
  const store=new Store(catalog,new MemoryStorage());
  const p=profile('7',{ribbon:2,carry:33,observedFrequency:2000});
  await store.saveProfile(0,p);const saved=await store.mutate(1,s=>s.currentTeam=[p.id]);
  const edited=changeProfileSpecies(catalog,saved.profiles[0],'9');
  assert.deepEqual(fields(edited),[null,null]);assert.equal(edited.id,p.id);assert.equal(edited.skillLevel,p.skillLevel);
  const after=await store.saveProfile(2,edited,saved.profiles[0]);
  assert.equal(after.profiles.length,1);assert.deepEqual(after.currentTeam,[p.id]);
  const evolved=after.profiles[0];
  assert.equal(evolved.speciesId,'9');assert.equal(carryCapacity(catalog,evolved),30);
  assert.equal(actualFrequency(catalog,evolved),frequency(catalog,evolved));
  assert.notEqual(actualFrequency(catalog,evolved),2000);
  assert.equal(changeProfileSpecies(catalog,p,'25').id,p.id);
  assert.equal(changeProfileSpecies(catalog,p,'7'),p);
  assert.equal(evolveProfile(catalog,p,'9').skillLevel,p.skillLevel+2);
  assert.deepEqual(fields(p),[2000,33]);
  const concurrent=mergeProfileEdits(p,edited,{...p,nickname:'远端昵称',carry:42,observedFrequency:1234});
  assert.deepEqual(fields(concurrent),[null,null]);assert.equal(concurrent.nickname,'远端昵称');
});
