import {EVOLUTION_CONDITIONS} from './evolution-conditions-data.js';
import {evolutionTargets,evolveProfile} from './evolution.js';
import {grade,production,profileAtLevel} from './math.js';

export const RIBBON_SLEEP_HOURS=[0,200,500,1000,2000];
const ITEM_NAMES={'Water Stone':'水之石','Thunder Stone':'雷之石','Fire Stone':'火之石','Leaf Stone':'叶之石','Ice Stone':'冰之石','Moon Stone':'月之石','Sun Stone':'日之石','Shiny Stone':'光之石','Dusk Stone':'暗之石','Dawn Stone':'觉醒之石',"King's Rock":'王者之证','Linking Cord':'联系绳','Metal Coat':'金属膜','Razor Claw':'锐利之爪','Oval Stone':'浑圆之石'};

export function evolutionRoute(catalog,p,targetId){
  if(!evolutionTargets(catalog,p).some(s=>s.id===targetId))return null;
  const queue=[{id:p.speciesId,steps:[]}],seen=new Set();
  while(queue.length){
    const {id,steps}=queue.shift();if(seen.has(id))continue;seen.add(id);
    for(const rule of Object.values(EVOLUTION_CONDITIONS).filter(r=>r.from===id)){
      if(!catalog.pokemon.get(rule.to)?.available)continue;
      const path=[...steps,rule];if(rule.to===targetId)return path;
      queue.push({id:rule.to,steps:path});
    }
  }
  return null;
}

// Actual eligibility always uses the recorded level, never the appraisal preview level.
export function evolutionEligibility(catalog,p,targetId,{confirmedTargets=[],now=new Date()}={}){
  const route=evolutionRoute(catalog,p,targetId);
  if(!route)return {known:false,ready:false,conditions:[{kind:'unknown',status:'unknown',text:'进化条件待核对'}],route:[]};
  const conditions=[],items={};
  const add=(kind,text,met)=>conditions.push({kind,text,status:met==null?'unknown':met?'met':'missing'});
  const level=Math.max(1,...route.map(r=>r.level||1)),candy=route.reduce((n,r)=>n+r.candy,0);
  for(const step of route)for(const item of step.items||[])items[item]=(items[item]||0)+1;
  if(level>1)add('level','Lv.'+level,p.level==null?null:p.level>=level);
  const hours=Math.max(0,...route.map(r=>r.sleepHours||0)),ribbonHours=RIBBON_SLEEP_HOURS[p.ribbon||0];
  if(hours){
    const knownHours=p.sleepHours??(ribbonHours>=hours?ribbonHours:null);
    add('sleep','共同睡眠 '+hours+' 小时',knownHours==null?null:knownHours>=hours);
  }
  for(const gender of new Set(route.map(r=>r.gender).filter(Boolean)))add('gender',gender==='male'?'雄性':'雌性',p.gender==null?null:p.gender===gender);
  const times=[...new Set(route.map(r=>r.time).filter(Boolean))],hour=new Date(now).getHours();
  for(const time of times)add('time',time==='day'?'当地 06:00–18:00':'当地 18:00–次日 06:00',time==='day'?hour>=6&&hour<18:hour>=18||hour<6);
  for(const required of new Set(route.map(r=>r.skillLevel).filter(Boolean)))add('skillLevel','主技能 Lv.'+required,p.skillLevel==null?null:p.skillLevel>=required);
  if(p.speciesId==='848')add('nature','性格决定进化形态',p.nature?true:null);
  const confirmed=confirmedTargets.includes(targetId);
  add('materials',candy+' 颗糖果'+Object.entries(items).map(([name,n])=>' · '+(ITEM_NAMES[name]||name)+' ×'+n).join(''),confirmed?true:null);
  return {known:true,ready:conditions.every(c=>c.status==='met'),conditions,route,level,candy,items,
    missing:conditions.filter(c=>c.status==='missing'),unknown:conditions.filter(c=>c.status==='unknown')};
}

const countIngredients=r=>Object.values(r.ingredients).reduce((n,x)=>n+x,0);
function gainFor(specialty,before,after){
  if(!before.available||!after.available)return null;
  let label,unit=' / 日',a,b,comparable=true;
  if(specialty==='Berries'){label='树果能量';a=before.berryEnergy;b=after.berryEnergy;}
  else if(specialty==='Ingredients'){label='普通食材';a=countIngredients(before);b=countIngredients(after);}
  else if(before.effect.kind===after.effect.kind&&['strength','selfEnergy','teamEnergy'].includes(after.effect.kind)){
    label=after.effect.kind==='strength'?'技能能量':'技能回复活力';a=before.triggers*before.effect.amount;b=after.triggers*after.effect.amount;
  }else{label='技能触发';a=before.triggers;b=after.triggers;comparable=before.effect.kind===after.effect.kind&&before.effect.name===after.effect.name;}
  return {label,unit,before:a,after:b,delta:b-a,percent:a>0?(b/a-1)*100:null,comparable};
}

export function evolutionAdvice(catalog,p,{level=p.level,settings={},threshold=80,profiles=[],currentTeam=[],confirmedTargets=[],now=new Date()}={}){
  const targets=evolutionTargets(catalog,p);if(!targets.length)return null;
  const source=catalog.pokemon.get(p.speciesId),members=currentTeam.map(id=>profiles.find(p=>p.id===id)).filter(Boolean);
  const hasHealer=members.some(p=>catalog.data.mainSkills[catalog.pokemon.get(p.speciesId)?.mainSkill]?.kind==='teamEnergy');
  const kinds=new Set(targets.map(s=>catalog.data.mainSkills[s.mainSkill]?.kind)),branching=kinds.size>1;
  const candidates=targets.map(species=>{
    const eligibility=evolutionEligibility(catalog,p,species.id,{confirmedTargets,now});
    const atLevel=Math.max(level||p.level||1,eligibility.level||1),base=profileAtLevel(catalog,p,atLevel),evolved=evolveProfile(catalog,base,species.id);
    const before=production(catalog,base,settings),after=production(catalog,evolved,settings),quality=grade(catalog,evolved,atLevel,threshold);
    const decisionLevel=Math.max(p.level||1,eligibility.level||1),decisionBase=profileAtLevel(catalog,p,decisionLevel);
    const decisionGain=decisionLevel===atLevel?gainFor(source.specialty,before,after):gainFor(source.specialty,production(catalog,decisionBase,settings),production(catalog,evolveProfile(catalog,decisionBase,species.id),settings));
    const gain=gainFor(source.specialty,before,after),kind=after.available?after.effect.kind:catalog.data.mainSkills[species.mainSkill]?.kind;
    let priority=0,reason='';
    if(branching&&source.specialty==='Skills'){
      if(members.length===5&&!hasHealer&&kind==='teamEnergy'){priority=4;reason='本周队伍缺少全队活力支援';}
      else if(settings.teamMode==='ingredients'&&kind==='ingredients'){priority=4;reason='配合本周食材方向';}
      else if((settings.favorites||[]).includes(species.berry)){priority=3;reason='匹配本周喜爱树果';}
      else if(kind==='strength'){priority=2;reason='补充直接技能能量';}
    }
    return {species,profile:evolved,level:atLevel,eligibility,before,after,grade:quality,gain,decisionGain,decisionLevel,priority,reason,
      invest:quality.available&&quality.score!=null&&quality.score>=threshold,
      ribbonChanged:(p.ribbon||0)>=2&&source.evolutionLeft!==species.evolutionLeft,roleChanged:source.specialty!==species.specialty};
  });
  const eligibleSex=candidates.filter(c=>!c.eligibility.conditions.some(x=>x.kind==='gender'&&x.status==='missing'));
  const ranked=[...eligibleSex].sort((a,b)=>Number(b.invest)-Number(a.invest)||b.priority-a.priority||Number(Boolean(b.gain?.comparable&&b.gain.delta>0))-Number(Boolean(a.gain?.comparable&&a.gain.delta>0))||((b.gain?.comparable?b.gain.percent:null)??-Infinity)-((a.gain?.comparable?a.gain.percent:null)??-Infinity)||(b.grade.score??0)-(a.grade.score??0));
  const best=ranked.find(c=>c.grade.available&&c.after.available)||ranked[0]||candidates[0];
  if(!best)return null;
  let verdict,timing;
  if(!best.grade.available||!best.after.available){verdict='补齐资料后再判断';timing=[...(best.grade.missing||[]),...(best.after.missing||[])].filter((v,i,a)=>a.indexOf(v)===i).slice(0,3).join('、');}
  else if(!best.invest){verdict='暂不优先进化';timing='目标形态的同种评分仍低于留用线，先保留资源。';}
  else if(best.gain?.comparable&&best.gain.delta<=0&&!best.priority){verdict=best.roleChanged?'当前用途暂缓进化':'暂缓进化';timing='按当前'+(source.specialty==='Berries'?'树果':source.specialty==='Ingredients'?'食材':'技能')+'用途的收益没有提升'+(best.ribbonChanged?'，已计入进化后的缎带变化。':'。')+(best.roleChanged?'进化后擅长类型会改变，未折算的随机技能收益另行适配。':'');}
  else if(best.decisionGain?.comparable&&best.decisionGain.delta<=0&&!best.priority){verdict='先培养，再考虑进化';timing='当前 Lv.'+best.decisionLevel+' 的对应用途收益没有提升；所选 Lv.'+best.level+' 培养目标有提升，达到该档后再核对进化条件。';}
  else if(!best.eligibility.known){verdict='值得培养，进化条件待核对';timing='收益可比较，暂不能判断何时能进化。';}
  else if(best.eligibility.missing.length){verdict='值得培养，条件满足后进化';timing='先满足：'+best.eligibility.missing.map(c=>c.text).join('、')+'。';}
  else if(!best.eligibility.ready){verdict='建议进化，先核对条件';timing='待确认：'+best.eligibility.unknown.map(c=>c.text).join('、')+'。';}
  else{verdict='建议现在进化';timing='已确认本路线的等级、材料和其他必要条件。';}
  return {best,candidates,verdict,timing,keep:candidates.some(c=>c.invest),branching,
    note:'同种效率分保持原公式；培养建议结合进化形评分、对应用途的日产出和实际条件。不同技能用途不直接换算成同一收益。材料仅按本次手动确认，不追踪游戏背包。'};
}
