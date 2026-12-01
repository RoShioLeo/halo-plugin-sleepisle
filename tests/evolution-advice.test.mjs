import test from 'node:test';
import assert from 'node:assert/strict';
import {catalog,profile,MemoryStorage} from './helpers.mjs';
import {Store} from '../web/core/storage.js';
import {EVOLUTION_TARGETS} from '../web/core/evolution-data.js';
import {EVOLUTION_CONDITIONS} from '../web/core/evolution-conditions-data.js';
import {evolutionRoute,evolutionEligibility,evolutionAdvice} from '../web/core/evolution-advice.js';

test('every currently available direct lineage has sourced evolution requirements',()=>{
  for(const [source,targets] of Object.entries(EVOLUTION_TARGETS))for(const target of targets){
    const a=catalog.pokemon.get(source),b=catalog.pokemon.get(target);
    if(!a?.available||!b?.available||b.evolutionCount!==a.evolutionCount+1)continue;
    const rule=EVOLUTION_CONDITIONS[source+'>'+target];
    assert.ok(rule,source+'>'+target);assert.ok(rule.candy>0);assert.match(rule.source,/^https:\/\/www\.serebii\.net\/pokemonsleep\/pokemon\//);
  }
});

test('multi-stage routes aggregate only the remaining steps and materials',()=>{
  const p=profile('7',{level:10});
  assert.deepEqual(evolutionRoute(catalog,p,'9').map(r=>r.to),['8','9']);
  const result=evolutionEligibility(catalog,p,'9');
  assert.equal(result.level,27);assert.equal(result.candy,120);assert.equal(result.ready,false);
  assert.equal(evolutionEligibility(catalog,profile('8'),'9').candy,80);
  assert.equal(evolutionRoute(catalog,p,'134'),null);
});

test('a high preview level never marks the actual evolution level or materials fulfilled',()=>{
  const p=profile('7',{level:10}),before=structuredClone(p);
  const result=evolutionAdvice(catalog,p,{level:60,threshold:0});
  assert.ok(result.candidates.every(c=>c.eligibility.conditions.some(x=>x.kind==='level'&&x.status==='missing')));
  assert.ok(result.candidates.every(c=>!c.eligibility.ready));assert.deepEqual(p,before);
  assert.notEqual(result.verdict,'建议现在进化');
});

test('unrecorded materials are unknown, and readiness requires explicit confirmation for that route',()=>{
  const p=profile('7');
  assert.equal(evolutionEligibility(catalog,p,'8').unknown.find(x=>x.kind==='materials').status,'unknown');
  assert.equal(evolutionEligibility(catalog,p,'8',{confirmedTargets:['8']}).ready,true);
  assert.equal(evolutionEligibility(catalog,p,'9',{confirmedTargets:['8']}).ready,false);
});

test('ribbons prove sufficient shared sleep only when their actual tier establishes the requirement',()=>{
  const day=new Date(2026,11,1,12),p=profile('133',{ribbon:0});
  assert.equal(evolutionEligibility(catalog,p,'700').conditions.find(x=>x.kind==='sleep').status,'unknown');
  assert.equal(evolutionEligibility(catalog,{...p,sleepHours:149.9},'700').conditions.find(x=>x.kind==='sleep').status,'missing');
  assert.equal(evolutionEligibility(catalog,{...p,sleepHours:150},'700').conditions.find(x=>x.kind==='sleep').status,'met');
  assert.equal(evolutionEligibility(catalog,{...p,ribbon:1},'196',{now:day,confirmedTargets:['196']}).ready,true);
});

test('day and night requirements use their own 06:00 and 18:00 boundaries',()=>{
  const p=profile('133',{ribbon:1});
  for(const [hour,day] of [[5,false],[6,true],[17,true],[18,false]]){
    const now=new Date(2026,11,1,hour);
    assert.equal(evolutionEligibility(catalog,p,'196',{now,confirmedTargets:['196']}).ready,day);
    assert.equal(evolutionEligibility(catalog,p,'197',{now,confirmedTargets:['197']}).ready,!day);
  }
});

test('gender-limited branches are never recommended to an incompatible recorded individual',()=>{
  const p=profile('281',{gender:'female'}),result=evolutionAdvice(catalog,p,{threshold:0});
  assert.equal(evolutionEligibility(catalog,p,'475').conditions.find(x=>x.kind==='gender').status,'missing');
  assert.notEqual(result.best.species.id,'475');
  assert.equal(evolutionEligibility(catalog,{...p,gender:null},'475').conditions.find(x=>x.kind==='gender').status,'unknown');
});

test('unevolved ribbon speed can make evolution worse and is reflected in the verdict',()=>{
  const p=profile('288',{ribbon:4,carry:null}),result=evolutionAdvice(catalog,p,{threshold:0});
  assert.equal(result.best.profile.ribbon,4);assert.ok(result.best.ribbonChanged);
  assert.ok(result.best.gain.delta<0);assert.match(result.verdict,/暂缓进化/);assert.equal(result.best.roleChanged,false);
  const without=evolutionAdvice(catalog,{...p,ribbon:0},{threshold:0});
  assert.notEqual(result.best.before.rates.frequency,without.best.before.rates.frequency);
  assert.equal(result.best.after.rates.frequency,without.best.after.rates.frequency);
});

test('unknown production or future subskills do not become invented gains',()=>{
  const p=catalog.profile({speciesId:'7',level:1}),result=evolutionAdvice(catalog,p,{level:60});
  assert.equal(result.verdict,'补齐资料后再判断');assert.equal(result.best.gain,null);
  assert.notEqual(result.verdict,'建议现在进化');
});

test('individual gender and shared sleep persist through archive save and keep constraints',async()=>{
  const store=new Store(catalog,new MemoryStorage()),p=profile('133',{gender:'male',sleepHours:151.5});
  await store.saveProfile(0,p);assert.equal(store.load().profiles[0].gender,'male');assert.equal(store.load().profiles[0].sleepHours,151.5);
  assert.throws(()=>catalog.profile({...p,gender:'unknown'}),/性别/);
  assert.throws(()=>catalog.profile({...p,sleepHours:-1}),/睡眠/);
  assert.throws(()=>catalog.profile({...p,ribbon:4}),/缎带/);
});

test('future preview gains cannot make a currently worse evolution an immediate recommendation',()=>{
  const p=profile('7',{observedFrequency:100,carry:200}),result=evolutionAdvice(catalog,p,{level:60,threshold:0,confirmedTargets:['8','9']});
  assert.ok(result.best.gain.delta>0);assert.ok(result.best.decisionGain.delta<0);
  assert.equal(result.best.decisionLevel,p.level);assert.equal(result.verdict,'先培养，再考虑进化');
});
