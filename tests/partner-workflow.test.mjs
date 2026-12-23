import test from 'node:test';
import assert from 'node:assert/strict';
import {catalog,profile,MemoryStorage} from './helpers.mjs';
import {Store} from '../web/core/storage.js';
import {changeProfileSpecies,evolutionTargets,evolveProfile} from '../web/core/evolution.js';
import {lineGrade,preferredBranch} from '../web/core/evolution-grade.js';
import {evolutionEligibility} from '../web/core/evolution-advice.js';
import {evaluateTeam} from '../web/core/team.js';
import {normalizePokemon} from '../web/core/recognition.js';
import {grade,production} from '../web/core/math.js';
import {trainingContext,trainingAdvice} from '../web/core/training-advice.js';
import {searchTerms} from '../web/core/search.js';
import {createGameViews} from '../web/game-view.js';

const recognized=raw=>normalizePokemon(catalog,{pokemon:raw}).profile.speciesId;
test('all berry names resolve to their own type, sprite and partner across Chinese scripts',()=>{
  const pairs=[
    ['persim','normal','柿仔果'],['leppa','fire','苹野果','蘋野果'],['oran','water','橙橙果'],
    ['grepa','electric','萄葡果'],['durin','grass','金枕果'],['rawst','ice','莓莓果'],
    ['cheri','fighting','樱子果','櫻子果'],['chesto','poison','零余果','零餘果'],['figy','ground','勿花果'],
    ['pamtre','flying','椰木果'],['mago','psychic','芒芒果'],['lum','bug','木子果'],
    ['sitrus','rock','文柚果'],['bluk','ghost','墨莓果'],['yache','dragon','番荔果'],
    ['wiki','dark','异奇果','異奇果'],['belue','steel','靛莓果'],['pecha','fairy','桃桃果']
  ];
  assert.equal(catalog.berries.size,pairs.length);
  for(const [id,type,name,tw=name] of pairs){
    const berry=catalog.berries.get(id);
    assert.deepEqual([berry.type,berry.name,berry.image],[type,name,'img/berries/'+id+'.png']);
    for(const text of new Set([name,tw]))assert.equal(catalog.single('berries',text)?.id,id);
  }
  for(const p of catalog.pokemon.values())assert.equal(catalog.berries.get(p.berry)?.type,p.type,p.id);
  assert.equal(recognized({speciesName:'六尾',berryName:'蘋野果'}),'37');
});
test('box potential takes the best grade on each legal line without mutating the actual partner',()=>{
  for(const s of catalog.pokemon.values()){
    if(!s.available)continue;
    const p=profile(s.id,{gender:'female',level:12}),before=structuredClone(p);
    for(const level of [12,30,60]){
      const possible=[p];
      for(const t of evolutionTargets(catalog,p)){
        const gate=evolutionEligibility(catalog,p,t.id);
        if(!gate.known||gate.level>level||gate.conditions.some(x=>x.kind==='gender'&&x.status!=='met'))continue;
        possible.push(evolveProfile(catalog,p,t.id));
      }
      const scores=possible.map(x=>grade(catalog,x,level).score).filter(Number.isFinite);
      const best=lineGrade(catalog,p,level);
      if(scores.length)assert.ok(Math.abs(best.score-Math.max(...scores))<1e-7,s.name);
      assert.ok(possible.some(x=>x.speciesId===best.speciesId));
    }
    assert.deepEqual(p,before);
  }
});
test('branch recommendation excludes impossible routes and uses lineup energy to break displayed ties',()=>{
  const eevee=profile('133',{level:40}),party=[eevee,profile('9'),profile('157')];
  const context=trainingContext(catalog,{profiles:party,currentTeam:party.map(p=>p.id),dishType:'salad'});
  const branch=preferredBranch(catalog,eevee,context);
  assert.ok(branch.energy>0);
  const projected=evolveProfile(catalog,eevee,branch.species.id);
  assert.equal(branch.energy,evaluateTeam(catalog,[...party.slice(1),projected],{},'salad').score);
  for(const target of evolutionTargets(catalog,eevee)){
    const test=evolveProfile(catalog,eevee,target.id);
    const score=Math.round(grade(catalog,test,40).score*10);
    assert.ok(score<=Math.round(branch.score*10));
    if(score===Math.round(branch.score*10))assert.ok(evaluateTeam(catalog,[...party.slice(1),test],{},'salad').score<=branch.energy);
  }
  assert.equal(preferredBranch(catalog,profile('281',{gender:'female'}),context),null);
  assert.equal(preferredBranch(catalog,profile('848',{nature:'Adamant'}),context),null);
  const young={...eevee,level:16,ingredients:['milk',null,null]};
  const early=preferredBranch(catalog,young,context);
  assert.equal(early.level,30);assert.equal(early.energyLevel,16);
  assert.equal(early.tied.length,1);
  assert.equal(evolutionEligibility(catalog,eevee,branch.species.id).ready,false);
  assert.ok(preferredBranch(catalog,profile('280',{gender:'male'}),context)?.tied.length);
});
test('screenshot names preserve region, costumes, size and musical form',()=>{
  for(const [speciesName,form,id] of [
    ['卡蒂狗','洗翠','58-hisui'],['卡蒂狗【洗翠形態】',null,'58-hisui'],
    ['風速狗（洗翠的樣子）','洗翠','59-hisui'],['Hisuian Arcanine',null,'59-hisui'],
    ['阿羅拉的樣子六尾',null,'37-alola'],['九尾','Alolan Form','38-alola'],
    ['烏波','帕底亞的樣子','194-paldea'],['皮卡丘','船長','25-captain'],
    ['聖誕伊布',null,'133-holiday'],['海豹球','佳節','363-holiday'],
    ['南瓜精','小顆種','710-small'],['巨颗种南瓜怪人',null,'711-jumbo'],
    ['颤弦蝾螈','高调的样子','849-amped'],['低調顫弦蠑螈',null,'849-lowkey']
  ])assert.equal(recognized({speciesName,form}),id,speciesName);
  assert.throws(()=>recognized({speciesName:'皮卡丘',form:'万圣节'}),/手动选择/);
  assert.throws(()=>recognized({speciesName:'卡蒂狗',form:'阿罗拉'}),/手动选择/);
});
test('only unambiguous panel evidence can change a plain species name',()=>{
  assert.equal(recognized({speciesName:'卡蒂狗',mainSkillName:'幫手照應S'}),'58-hisui');
  assert.equal(recognized({speciesName:'卡蒂狗',ingredients:[{slot:2,id:'mushroom'}]}),'58-hisui');
  assert.equal(recognized({speciesName:'六尾',berryName:'莓莓果'}),'37-alola');
  assert.equal(recognized({speciesName:'卡蒂狗',shiny:true}),'58');
  assert.equal(recognized({speciesId:'58',ingredients:[{slot:2,id:'mushroom'}]}),'58');
  assert.throws(()=>recognized({speciesName:'卡蒂狗',form:'洗翠',berryName:'苹野果'}),/手动选择/);
  assert.throws(()=>recognized({speciesName:'卡蒂狗',mainSkillName:'帮手支援S',berryName:'文柚果'}),/手动选择/);
});
test('correcting a variant keeps one box entry and the same party slot',async()=>{
  const store=new Store(catalog,new MemoryStorage());
  const p=profile('58',{id:'partner',level:12,ingredients:['herb','sausage','milk']});
  await store.saveProfile(0,p);
  const before=await store.mutate(1,s=>s.currentTeam=[p.id]);
  const edited=changeProfileSpecies(catalog,before.profiles[0],'58-hisui');
  assert.deepEqual(edited.ingredients,['herb',null,null]);
  const after=await store.saveProfile(2,{...edited,level:18},before.profiles[0]);
  assert.deepEqual(after.profiles.map(x=>x.id),[p.id]);
  assert.deepEqual(after.currentTeam,[p.id]);
  assert.equal(after.profiles[0].speciesId,'58-hisui');
  assert.equal(after.profiles[0].level,18);
  assert.throws(()=>store.saveProfile(3,{...edited,id:null},after.profiles[0]),/伙伴记录/);
});
test('a high-level incumbent cannot block a better trainee with an unknown future subskill',()=>{
  const rookie=profile('155',{level:13,nature:'Adamant',subskills:['Berry Finding S','Helping Speed M',null,null,null]});
  const veteran=profile('157',{level:55,nature:'Modest',subskills:['Ingredient Finder S','Ingredient Finder M','Inventory Up L','Skill Trigger S','Skill Trigger M']});
  assert.ok(grade(catalog,veteran,30).score<40);
  assert.ok(production(catalog,veteran).berryEnergy>production(catalog,rookie).berryEnergy);
  for(const currentTeam of [[],[veteran.id],[rookie.id]]){
    const context=trainingContext(catalog,{profiles:[veteran,rookie],currentTeam});
    const advice=trainingAdvice(catalog,rookie,context);
    assert.equal(advice.tier,'priority');
    assert.equal(advice.basis.level,30);
    assert.equal(advice.basis.score,100);
    assert.match(advice.action,/进化为火岩鼠/);
    assert.notEqual(trainingAdvice(catalog,veteran,context).tier,'priority');
  }
});
test('box and picker search support full spelling, initials, form-first names and nicknames',()=>{
  const mon=catalog.pokemon.get('58-hisui');
  const terms=searchTerms(mon.name,...mon.aliases,'毛毛').split('|');
  for(const term of ['xckdg','kdgxc','xicuikadigou','maomao','mm'])assert.ok(terms.includes(term),term);
});
test('changing box order preserves stored order and sends unscored entries to the bottom',()=>{
  const profiles=[profile('157',{nature:null,level:65}),profile('58-hisui',{level:10})];
  const original=profiles.map(p=>p.id),state={profiles,settings:{threshold:80},currentTeam:[profiles[0].id]};
  const boxFilters={specialties:[],berries:[],ingredients:[],shiny:false,minScore:null};
  const blank=()=>'';
  for(const [boxSort,first] of Object.entries({team:0,level:0,score:1,dex:1,oldest:0,newest:1})){
    const ui=createGameViews({read:()=>({catalog,state,boxFilters,boxSearch:'',boxSort}),e:String,fmt:String,
      image:blank,input:blank,monImage:blank,button:blank,number:blank});
    assert.equal(ui.box().match(/data-action="view-profile" data-id="([^"]+)"/)[1],original[first]);
    assert.deepEqual(profiles.map(p=>p.id),original);
  }
});
