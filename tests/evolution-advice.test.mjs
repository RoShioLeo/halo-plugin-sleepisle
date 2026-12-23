import test from 'node:test';
import assert from 'node:assert/strict';
import {catalog,example,profile,MemoryStorage} from './helpers.mjs';
import {Store} from '../web/core/storage.js';
import {EVOLUTION_TARGETS} from '../web/core/evolution-data.js';
import {EVOLUTION_CONDITIONS} from '../web/core/evolution-conditions-data.js';
import {evolutionRoute,evolutionEligibility} from '../web/core/evolution-advice.js';
import {skillUpgrades,trainingAdvice,trainingContext} from '../web/core/training-advice.js';
import {evolveProfile} from '../web/core/evolution.js';
import {production,profileAtLevel} from '../web/core/math.js';
import {createGameViews} from '../web/game-view.js';
import {createEvolutionView} from '../web/evolution-view.js';

const training=(p,settings={threshold:0},options={})=>trainingAdvice(catalog,p,trainingContext(catalog,{settings}),options);
const evolutionView=createEvolutionView({
  e:String,image:()=>'',monImage:()=>'',help:()=>'',fmt:String,evolutionMaterials:()=>[]
},{
  modal:(_id,title,body,_footer,attrs)=>'<dialog '+attrs+'><h2>'+title+'</h2>'+body+'</dialog>',
  materials:(_catalog,_id,{candy,items},label)=>candy||Object.keys(items).length?'<p data-candy="'+candy+'">'+label+'</p>':'',
  specialtyTag:species=>'<span>'+species.specialty+'</span>'
});
function renderBox(profiles,currentTeam=[],filters={}){
  const state={profiles,currentTeam,settings:{threshold:80}};
  const boxFilters={specialties:[],berries:[],ingredients:[],shiny:false,minScore:null,...filters};
  const empty=()=>'';
  return createGameViews({
    read:()=>({catalog,state,boxFilters,boxSearch:''}),e:String,image:empty,monImage:empty,
    fmt:(n,decimals)=>n.toLocaleString('zh-CN',{maximumFractionDigits:decimals}),help:empty,input:empty,number:empty,button:empty
  }).box();
}
const displayedPartners=box=>[...box.matchAll(/data-action="view-profile" data-id="([^"]+)"/g)].map(([,id])=>id);

test('the box renders saved partners with berry output on their original cards',()=>{
  const p=profile('93'),box=renderBox([p],[p.id]);
  assert.match(box,/class="partner-card-berry"/);
  assert.match(box,/data-action="view-profile" data-id="p-93"/);
  assert.doesNotMatch(box,/training-card|training-badge/);
});

test('a fully specified all-specialty partner does not show a missing-data score badge',()=>{
  const species=[...catalog.pokemon.values()].find(s=>s.available&&s.specialty==='All');
  const box=renderBox([profile(species.id)]);
  assert.match(box,/data-specialty="All"/);
  assert.doesNotMatch(box,/card-grade/);
});

test('box cards start with the current team in slot order and keep the stored bench order',()=>{
  const profiles=[profile('9'),profile('93'),profile('25'),profile('6')];
  const box=renderBox(profiles,['p-6','p-93']);
  assert.deepEqual(displayedPartners(box),['p-6','p-93','p-9','p-25']);
  assert.equal(box.match(/class="on-team"/g)?.length,2);
  assert.deepEqual(profiles.map(p=>p.id),['p-9','p-93','p-25','p-6']);
});

test('box filters combine score, shiny, specialties, berries and individual ingredient slots',()=>{
  const match={...example,id:'match',level:30,shiny:true},species=catalog.pokemon.get(match.speciesId);
  const other=profile('25',{shiny:true});
  const profiles=[{...match,id:'ordinary',shiny:false},{...match,id:'unknown',nature:null},other,match];
  const filters={specialties:[species.specialty,'Berries'],berries:[species.berry],ingredients:['cacao'],shiny:true,minScore:85.6};
  assert.deepEqual(displayedPartners(renderBox(profiles,[other.id,match.id],filters)),['match']);
  assert.deepEqual(displayedPartners(renderBox(profiles,[],{...filters,minScore:85.7})),[]);
  assert.match(renderBox(profiles,[],{...filters,minScore:100}),/无匹配结果/);
  const either={specialties:[species.specialty,'Berries'],berries:[species.berry,catalog.pokemon.get(other.speciesId).berry]};
  assert.deepEqual(displayedPartners(renderBox([match,other],[],either)),['match',other.id]);
});

test('materials and a recorded ingredient unlock use the same counted tile',()=>{
  const p=profile('93',{level:40,nature:'Quiet',
    subskills:['Ingredient Finder M','Helping Speed S','Dream Shard Bonus','Inventory Up M','Skill Trigger M']});
  const advice=training(p),slot=catalog.ingredientSlots(p)[2],ingredient=catalog.ingredients.get(slot.id);
  assert.deepEqual(advice.later.slot,catalog.ingredientSlots(p,60)[2]);
  const views=createGameViews({read:()=>({catalog,draft:p}),e:String,image:()=>'',monImage:()=>'',help:(_text,_label,graphic)=>graphic});
  const card=views.trainingAdvice(advice);
  assert.equal(card.match(/class="ingredient-count"/g)?.length,3);
  assert.ok(card.includes('alt="'+ingredient.name+'"'));
  assert.ok(card.includes('×'+slot.count+'</b>'));
  const unrecorded=training(catalog.profile({...p,ingredients:[...p.ingredients.slice(0,2),null]}));
  assert.equal(unrecorded.later?.slot,undefined);
});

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
  const step=evolutionEligibility(catalog,p,'9',{lastStepOnly:true});
  assert.equal(step.candy,80);assert.equal(step.route.length,2);
  assert.equal(evolutionRoute(catalog,p,'134'),null);
});

test('ordinary evolution displays its steps without repeating a shared skill',()=>{
  const html=evolutionView(catalog,profile('7',{level:10}),{});
  assert.match(html,/data-evolution-layout="line"/);
  assert.match(html,/杰尼龟.*卡咪龟.*data-candy="40".*水箭龟.*data-candy="80"/);
  assert.doesNotMatch(html,/evolution-skill|data-candy="120"/);
  assert.equal(html.match(/data-evolution-materials=/g)?.length,1);
});

test('branch choices share candy and retain the shared stages before a fork',()=>{
  const eevee=evolutionView(catalog,profile('133'),{});
  assert.match(eevee,/data-evolution-layout="branch"/);
  assert.equal(eevee.match(/data-candy="80"/g)?.length,1);
  assert.equal(eevee.match(/class="evolution-choice"/g)?.length,8);
  assert.equal(eevee.match(/class="evolution-skill"/g)?.length,8);
  const ralts=evolutionView(catalog,profile('280',{gender:'male'}),{});
  assert.match(ralts,/拉鲁拉丝.*奇鲁莉安.*evolution-choices.*沙奈朵.*艾路雷朵/);
  const female=evolutionView(catalog,profile('280',{gender:'female'}),{});
  assert.match(female,/data-evolution-layout="line"/);
  assert.doesNotMatch(female,/艾路雷朵/);
});

test('the training route starts with the first reachable evolution rather than the final form',()=>{
  const p=profile('7',{level:10}),before=structuredClone(p);
  const result=training(p);
  assert.equal(result.action,'升至 Lv.12');
  assert.deepEqual(result.materials,{candy:40,items:{}});
  assert.equal(result.routes[0].species.id,'8');
  assert.equal(result.routes[0].eligibility.candy,40);
  assert.equal(result.routes[0].eligibility.ready,false);
  assert.deepEqual(p,before);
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
  const p=profile('281',{gender:'female'}),result=training(p);
  assert.equal(evolutionEligibility(catalog,p,'475').conditions.find(x=>x.kind==='gender').status,'missing');
  assert.deepEqual(result.routes.map(route=>route.species.id),['282']);
  assert.equal(evolutionEligibility(catalog,{...p,gender:null},'475').conditions.find(x=>x.kind==='gender').status,'unknown');
});

test('unevolved ribbon speed can make evolution worse and is reflected in the verdict',()=>{
  const p=profile('288',{ribbon:4,carry:null}),result=training(p);
  assert.equal(result.routes[0].profile.ribbon,4);
  assert.equal(result.evolution.kind,'hold');
  assert.equal(result.action,'保留当前形态');
  assert.ok(production(catalog,p).rates.frequency<production(catalog,{...p,ribbon:0}).rates.frequency);
});

test('a short-term evolution gain does not hide a known later loss of the same ingredient',()=>{
  const p=profile('113',{level:40,ribbon:4,carry:null,ingredients:['egg','egg','egg']});
  const delta=level=>{
    const form=profileAtLevel(catalog,p,level);
    return production(catalog,evolveProfile(catalog,form,'242')).ingredients.egg-production(catalog,form).ingredients.egg;
  };
  assert.ok(delta(40)>0);
  assert.ok(delta(60)<0);
  const result=training(p,{threshold:0},{confirmedTargets:['242']});
  assert.equal(result.action,'保留当前形态');
  assert.match(result.note,/特选蛋产量/);
});

test('unknown production or future subskills do not become invented gains',()=>{
  const p=catalog.profile({speciesId:'7',level:1}),result=training(p);
  assert.equal(result.tier,'missing');
  assert.equal(result.action,'补齐资料');
  assert.match(result.note,/缺少性格/);
});

test('individual gender and shared sleep persist through archive save and keep constraints',async()=>{
  const store=new Store(catalog,new MemoryStorage()),p=profile('133',{gender:'male',sleepHours:151.5});
  await store.saveProfile(0,p);assert.equal(store.load().profiles[0].gender,'male');assert.equal(store.load().profiles[0].sleepHours,151.5);
  assert.throws(()=>catalog.profile({...p,gender:'unknown'}),/性别/);
  assert.throws(()=>catalog.profile({...p,sleepHours:-1}),/睡眠/);
  assert.throws(()=>catalog.profile({...p,ribbon:4}),/缎带/);
});

test('a later benefit cannot make a currently worse evolution immediate',()=>{
  const p=profile('7',{level:40,observedFrequency:100,carry:200}),result=training(p,{threshold:0},{confirmedTargets:['8']});
  assert.equal(result.action,'升至 Lv.50');
  assert.match(result.note,/卡咪龟/);
});

test('branch choices wait for a purpose and material checks use the exact direct route',()=>{
  const eevee=profile('133',{level:40});
  const branch=training(eevee,{threshold:0,favorites:['oran'],teamMode:'berries'},{confirmedTargets:['134']});
  assert.ok(branch.branch?.species);
  const selected=branch.routes.find(r=>r.species.id===branch.branch.species.id);
  if(!selected.eligibility.ready)assert.doesNotMatch(branch.action,/^进化为/);
  assert.ok(branch.routes.some(x=>x.species.id==='134'&&x.eligibility.ready));
  const squirtle=profile('7',{level:12});
  assert.equal(training(squirtle).action,'进化为卡咪龟');
  assert.equal(training(squirtle,undefined,{confirmedTargets:['8']}).routes[0].eligibility.ready,true);
  const haunter=training(profile('93',{level:40}));
  assert.equal(haunter.action,'进化为耿鬼');
  assert.deepEqual(haunter.materials,{candy:80,items:{'Linking Cord':1}});
});

test('skill seeds use unlocked slots, exact upgrade tiers and duplicate checks across all slots',()=>{
  const p=profile('133',{level:27,subskills:['Helping Speed S','Inventory Up S','Skill Trigger S','Helping Speed M','Skill Level Up M']});
  const result=skillUpgrades(catalog,p);
  assert.deepEqual(result.main,{level:p.skillLevel,max:7});
  assert.deepEqual(result.sub.map(x=>[x.level,x.to,x.unlocked]),[[25,'持有上限提升M',true],[50,'技能几率提升M',false]]);
  const multiple=skillUpgrades(catalog,{...p,level:50});
  assert.equal(multiple.sub.filter(x=>x.unlocked).length,2);
  assert.equal(skillUpgrades(catalog,{...p,level:null}).sub.some(x=>x.unlocked),false);
  assert.ok(skillUpgrades(catalog,{...p,subskills:p.subskills.map((id,i)=>i<2?id:null)}).complete);
  assert.equal(skillUpgrades(catalog,{...p,subskills:[p.subskills[0],null,null,null,null]}).complete,false);
});

test('multiple suppliers of an ingredient can independently qualify for training',()=>{
  const weak=profile('9',{id:'weaker',level:30,nature:'Adamant'});
  const strong=profile('9',{id:'stronger',nickname:'奶源',level:40,nature:'Quiet',
    subskills:['Ingredient Finder M','Ingredient Finder S','Inventory Up L','Helping Speed M','Skill Level Up M']});
  const context=trainingContext(catalog,{profiles:[weak,strong],currentTeam:[strong.id],settings:{threshold:0}});
  const result=trainingAdvice(catalog,weak,context);
  assert.equal(result.tier,'priority');
  assert.equal(result.tier,training(weak).tier);
  assert.doesNotMatch(result.note||'',/奶源/);
  assert.equal(trainingAdvice(catalog,strong,context).tier,'priority');
});
