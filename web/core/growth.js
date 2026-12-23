import {UNLOCKS,INGREDIENT_UNLOCKS} from './catalog.js';
import {grade,production,profileAtLevel} from './math.js';
import {evolutionRoute,evolutionEligibility} from './evolution-advice.js';
import {evolutionTargets,evolveProfile} from './evolution.js';
import {levelCost} from './level-cost.js';
import {trainingAdvice,TRAINING_LEVEL_CAP} from './training-advice.js';

export const STAGES=[25,30,50,60,TRAINING_LEVEL_CAP];
export const KEEP_LABELS={invest:'重点培养',early:'即战力',late:'大器晚成',special:'特殊用途',wait:'暂缓培养',missing:'待补资料'};

export function growthContext(catalog,training){
  // Long-term comparisons exclude weekly and event bonuses.
  const settings={energyMultiplier:training.settings.energyMultiplier,collectionHours:training.settings.collectionHours};
  const team=training.peers.filter(x=>training.currentTeam.includes(x.profile.id)).map(({profile})=>({
    profile,species:catalog.pokemon.get(profile.speciesId),report:production(catalog,profile,settings)
  })).filter(x=>x.report.available);
  return {settings,team,training};
}

function routeFor(catalog,p,advice){
  if(advice.evolution?.kind==='hold')return [];
  if(advice.branch?.tied.length===1)return evolutionRoute(catalog,p,advice.branch.species.id);
  const paths=evolutionTargets(catalog,p).map(s=>evolutionRoute(catalog,p,s.id))
    .filter(path=>path?.length&&path.every(step=>!step.gender||step.gender===p.gender));
  const route=[];
  for(let i=0;paths.some(r=>r[i]);i++){
    const next=paths.filter(r=>r[i]).map(r=>r[i]);
    if(next.some(r=>r.to!==next[0].to))break;
    route.push(next[0]);
  }
  return route;
}

function focusFor(catalog,p,species,goals){
  if(species.specialty==='Ingredients'){
    const slots=catalog.ingredientSlots(p,60).filter(s=>s.id);
    const count=id=>slots.reduce((n,s)=>n+(s.id===id?s.count:0),0);
    const ids=[...new Set(slots.map(s=>s.id))].sort((a,b)=>count(b)-count(a));
    const id=ids.find(x=>goals.has(x))||ids.find(x=>x==='tail')||ids[0];
    const pattern=p.ingredients.map(k=>k?'ABC'[species.ingredientOptions[2].findIndex(x=>x.id===k)]||'?':'?').join('');
    return {metric:'ingredient',id,name:catalog.ingredients.get(id)?.name||'食材',pattern};
  }
  if(species.specialty==='Berries')return {metric:'berry',id:species.berry,name:catalog.berries.get(species.berry).name};
  return {metric:species.specialty==='All'?'all':'skill',id:species.mainSkill,name:catalog.data.mainSkills[species.mainSkill]?.name||'主技能'};
}

function output(report,species,focus){
  if(!report.available)return null;
  if(focus.metric==='berry')return species.berry===focus.id?report.berryEnergy:null;
  if(focus.metric==='ingredient')return report.ingredients[focus.id]||0;
  if(focus.metric==='skill'&&species.mainSkill===focus.id)return report.triggers;
  return null;
}

function seedTips(catalog,p,advice,invest){
  const {main,sub,complete}=advice.upgrades;
  const next=sub.filter(s=>s.unlocked);
  const role=catalog.pokemon.get(p.speciesId).specialty;
  const mainTip=main.max&&main.level>=main.max?'主技能已满级':
    !main.level?'先补主技能等级':advice.seedAdvice||(!invest||role!=='Skills'?'先留给常上阵的技能手':
      !main.max?'先核对技能上限':'长期上阵的话，可升至 Lv.'+(main.level+1));
  const useful=next.some(s=>{
    const fx=catalog.single('subskills',s.to)?.effects;
    return fx&&(fx.speed||role==='Skills'&&(fx.skill||fx.skillLevel)||role==='Ingredients'&&fx.ingredient);
  });
  const subTip=!complete?'先补齐已解锁的副技能':!invest?'确定培养再用':
    !next.length?'没有可强化的副技能':!useful?'当前强化项对专精帮助有限':
    next.length>1?'有 '+next.length+' 项可随机强化，想指定一项就先别用':'可定向强化为'+next[0].to;
  return {mainTip,subTip};
}

export function growthPlan(catalog,p,context,advice=trainingAdvice(catalog,p,context.training)){
  const {team,settings,training}=context;
  const line=training.settings.threshold??80,source=catalog.pokemon.get(p.speciesId);
  const route=routeFor(catalog,p,advice);
  const final=catalog.pokemon.get(route.at(-1)?.to)||source;
  const focus=focusFor(catalog,p,final,training.goals);
  const current=production(catalog,p,settings);
  const onTeam=training.currentTeam.includes(p.id);
  const cache=new Map();
  function at(level){
    if(cache.has(level))return cache.get(level);
    let target=source.id;
    for(const step of route){
      if((step.level||1)>level)break;
      target=step.to;
    }
    const base=profileAtLevel(catalog,p,level);
    const projected=target===p.speciesId?base:evolveProfile(catalog,base,target);
    const species=catalog.pokemon.get(target);
    const report=production(catalog,projected,settings);
    const g=STAGES.includes(level)?grade(catalog,projected,level,line):null;
    const skill=catalog.subskills.get(p.subskills[UNLOCKS.indexOf(level)]);
    const food=catalog.ingredientSlots(projected,level).find(s=>s.unlock===level&&s.id);
    const unlock=skill?.name||(food?catalog.ingredients.get(food.id).name+' ×'+food.count:'');
    const point={level,species,score:g?.score??null,report,unlock,output:output(report,species,focus)};
    cache.set(level,point);
    return point;
  }
  const stages=STAGES.map(at),now=output(current,source,focus);
  const passes=s=>s.score!=null&&s.score>=line;
  const later=stages.slice(2),late=later.find(passes);
  const usable=stages.slice(0,2).some(passes)||focus.metric==='berry'&&p.subskills.slice(0,2).includes('Berry Finding S');
  const longScore=later.filter(s=>s.score!=null).sort((a,b)=>b.score-a.score)[0]?.score??null;
  const tail=p.ingredients.includes('tail'),needed=focus.metric==='ingredient'&&training.goals.has(focus.id);
  const special=tail||needed||focus.metric==='all';
  const kind=!current.available?'missing':late?(usable||p.level>=late.level?'invest':'late'):
    special?'special':usable?'early':longScore==null?'missing':'wait';
  const future=stages.filter(s=>s.level>p.level);
  function effective(report,value){
    if(value==null)return null;
    return focus.metric==='skill'&&Number.isFinite(report.effect?.amount)?value*report.effect.amount:value;
  }
  const jumps=future.map(point=>{
    const prev=at(point.level-1);
    const before=effective(prev.report,prev.output),after=effective(point.report,point.output);
    const delta=before==null||after==null?null:after-before;
    const ratio=delta!=null&&before>0?delta/before:null;
    const effectChanged=focus.metric==='skill'&&prev.report.effect?.amount!==point.report.effect?.amount;
    return {...point,delta,ratio,effectChanged};
  });
  const dilution=focus.metric==='ingredient'?jumps.find(x=>[30,60].includes(x.level)&&x.ratio<=-.05):null;
  const useful=jumps.filter(s=>s.delta>0&&s.unlock&&(s.output===s.delta||s.ratio>=.05));
  const specialLevel=INGREDIENT_UNLOCKS[p.ingredients.indexOf(needed?focus.id:'tail')];
  let target=kind==='late'?jumps.find(s=>s.level===late.level):useful[0];
  if(kind==='special'||needed)target=jumps.find(s=>s.level===specialLevel)||target;
  const earlyLevel=stages.slice(0,2).find(passes)?.level??UNLOCKS[p.subskills.indexOf('Berry Finding S')];
  if(kind==='early'&&target?.level>30)target=null;
  if(dilution&&target?.level>=dilution.level)target=null;
  if(target?.output==null)target=null;
  if(kind==='wait'||kind==='missing'||focus.metric==='all')target=null;
  const evolution=advice.evolution,hold=evolution?.kind==='hold';
  const nextForm=route[0]&&catalog.pokemon.get(route[0].to);
  const nextLevel=nextForm?Math.max(route[0].level||1,p.level||1,evolution?.level||1):null;
  const worth=kind==='invest'||kind==='late'||needed&&kind==='special';
  const evoFirst=worth&&nextForm&&(!target||nextLevel<=target.level)&&!hold;
  const goal=target?.level??(evoFirst?nextLevel:kind==='early'&&earlyLevel>p.level&&!dilution?earlyLevel:null);
  const destination=goal?at(goal):null;
  const gate=destination&&destination.species.id!==p.speciesId?evolutionEligibility(catalog,p,destination.species.id):null;
  const price=goal?levelCost(catalog,p,goal):null;
  const expense=price?{...price,evolutionCandy:gate?.candy||0,items:gate?.items||{}}:null;
  const near=Boolean(target&&target.level-p.level<=5&&target.delta>0);
  const done=current.available&&!goal&&!advice.branch&&
    (!future.length||kind!=='wait'&&kind!=='missing'&&future.every(s=>s.output!=null));
  const gapId=[...training.goals].find(id=>(current.ingredients?.[id]||0)>0);
  const gap=gapId?{...training.gaps.get(gapId),id:gapId,daily:current.ingredients[gapId]}:null;
  const plan={p,focus,source,final,kind,label:KEEP_LABELS[kind],near,done,goal,target,expense,now,gap,
    stages,longScore,line,tail,needed,route,advice,dilution,seed:seedTips(catalog,p,advice,worth)};
  const candidates=team.filter(x=>x.profile.id!==p.id&&x.species.specialty===final.specialty)
    .map(x=>({profile:x.profile,species:x.species,output:output(x.report,x.species,focus)}))
    .filter(x=>x.output>0).sort((a,b)=>b.output-a.output);
  if(current.available&&candidates.length){
    const peer=candidates[0];
    const incumbent=team.find(member=>member.profile===peer.profile);
    const reference=effective(incumbent.report,peer.output);
    const ahead=now!=null&&effective(current,now)>reference;
    let level=ahead?p.level:null;
    for(let n=p.level;level==null&&n<=TRAINING_LEVEL_CAP;n++){
      const projected=at(n);
      if(projected.output!=null&&effective(projected.report,projected.output)>reference){level=n;break;}
      if(!projected.report.available)break;
    }
    plan.peer={...peer,ahead,level,form:ahead?source:level!=null?at(level).species:null};
  }
  const summary=(action,reason)=>({...plan,action,reason});
  if(kind==='missing')return summary('补齐资料',current.missing?.[0]||future.find(x=>!x.report.available)?.report.missing[0]||'补齐后再判断');
  if(done&&p.level>=TRAINING_LEVEL_CAP)return summary('已经练满','已达到当前培养上限，不用再喂糖');
  if(dilution&&!target)return summary('先别冲 Lv.'+dilution.level,
    '开新食材槽后，'+focus.name+'日产量约少 '+Math.round(-dilution.ratio*100)+'%');
  if(kind==='wait'){
    const job=focus.metric==='berry'?'收'+focus.name:focus.metric==='ingredient'?'补'+focus.name:'用'+focus.name;
    const reason=onTeam?'继续'+job+'，糖先留给下一只':'需要时再'+job+'，后期效率未过留用线';
    return summary(onTeam?'先用着，省下糖果':'暂时别喂糖',reason);
  }
  if(target){
    const effect=focus.metric==='berry'?'树果能量':focus.metric==='skill'?(target.effectChanged?'技能收益':'发动次数'):focus.name;
    const bonus=target.ratio>=.05?'，'+effect+'约多 '+Math.round(target.ratio*100)+'%':'';
    const extra=target.output>0&&target.delta===target.output?'，每天约 '+Number(target.output.toFixed(1))+' 个':bonus;
    const verb=kind==='late'?'Lv.'+goal+' 发力':'先练到 Lv.'+goal;
    return summary(verb,(target.unlock?'解锁'+target.unlock:'到这里更适合上阵')+extra);
  }
  if(hold)return summary('先不进化',evolution.note||'现在进化会损失产出');
  if(evoFirst){
    const choice=advice.routes.find(x=>x.species.id===nextForm.id);
    const gate=choice?.eligibility.conditions.find(c=>c.status!=='met'&&c.kind!=='materials');
    const ready=choice?.eligibility.ready;
    return summary(nextLevel>p.level?'先练到 Lv.'+nextLevel:ready?'可以进化':'准备进化',
      gate?.text||(ready?'可以进化成'+nextForm.name:'先确认'+nextForm.name+'的进化材料'));
  }
  if(kind==='special')return summary(tail?'留着产尾巴':needed?'留着补食材':'按用途保留',
    tail?'能带回美味尾巴':needed?'可以补'+focus.name+'的缺口':'复合专精，分别看三项产出');
  if(kind==='early'){
    if(goal>p.level)return summary('先练到 Lv.'+goal,'前期见效，之后先省糖');
    return summary('现在就能用',focus.name+'前期就能派上用场，先省糖');
  }
  if(done)return summary('可以先停手','后续没有明显的专精提升');
  if(advice.branch)return summary('先选进化方向','比较各条路线再花糖');
  return summary('先靠睡眠升级',future.find(x=>!x.report.available)?.report.missing[0]||'暂时不用集中喂糖');
}

const priority=plan=>plan.done?5:plan.kind==='missing'?6:
  plan.near?0:({invest:1,late:2,special:3,early:4,wait:7})[plan.kind];
export function compareGrowth(a,b){
  const cost=x=>x.expense?x.expense.candy+x.expense.evolutionCandy:Infinity;
  return priority(a)-priority(b)||cost(a)-cost(b)||
    (b.longScore??-1)-(a.longScore??-1);
}
