import {EVOLUTION_CONDITIONS} from './evolution-conditions-data.js';
import {evolutionTargets} from './evolution.js';

export const RIBBON_SLEEP_HOURS=[0,200,500,1000,2000];
export const EVOLUTION_ITEM_NAMES={'Water Stone':'水之石','Thunder Stone':'雷之石','Fire Stone':'火之石','Leaf Stone':'叶之石','Ice Stone':'冰之石','Moon Stone':'月之石','Sun Stone':'日之石','Shiny Stone':'光之石','Dusk Stone':'暗之石','Dawn Stone':'觉醒之石',"King's Rock":'王者之证','Linking Cord':'联系绳','Metal Coat':'金属膜','Razor Claw':'锐利之爪','Oval Stone':'浑圆之石'};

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
export function evolutionEligibility(catalog,p,targetId,{confirmedTargets=[],now=new Date(),lastStepOnly=false}={}){
  const route=evolutionRoute(catalog,p,targetId);
  if(!route)return {known:false,ready:false,conditions:[{kind:'unknown',status:'unknown',text:'进化条件待核对'}],route:[]};
  const steps=lastStepOnly?route.slice(-1):route;
  const conditions=[],items={};
  const add=(kind,text,met)=>conditions.push({kind,text,status:met==null?'unknown':met?'met':'missing'});
  const level=Math.max(1,...steps.map(r=>r.level||1)),candy=steps.reduce((n,r)=>n+r.candy,0);
  for(const step of steps)for(const item of step.items||[])items[item]=(items[item]||0)+1;
  if(level>1)add('level','Lv.'+level,p.level==null?null:p.level>=level);
  const hours=Math.max(0,...steps.map(r=>r.sleepHours||0)),ribbonHours=RIBBON_SLEEP_HOURS[p.ribbon||0];
  if(hours){
    const knownHours=p.sleepHours??(ribbonHours>=hours?ribbonHours:null);
    add('sleep','共同睡眠 '+hours+' 小时',knownHours==null?null:knownHours>=hours);
  }
  for(const gender of new Set(steps.map(r=>r.gender).filter(Boolean)))add('gender',gender==='male'?'雄性':'雌性',p.gender==null?null:p.gender===gender);
  const times=[...new Set(steps.map(r=>r.time).filter(Boolean))],hour=new Date(now).getHours();
  for(const time of times)add('time',time==='day'?'当地 06:00–18:00':'当地 18:00–次日 06:00',time==='day'?hour>=6&&hour<18:hour>=18||hour<6);
  for(const required of new Set(steps.map(r=>r.skillLevel).filter(Boolean)))add('skillLevel','主技能 Lv.'+required,p.skillLevel==null?null:p.skillLevel>=required);
  if(p.speciesId==='848')add('nature','性格决定进化形态',p.nature?true:null);
  const confirmed=confirmedTargets.includes(targetId);
  add('materials','进化材料',confirmed?true:null);
  return {known:true,ready:conditions.every(c=>c.status==='met'),conditions,route,level,candy,items,
    missing:conditions.filter(c=>c.status==='missing'),unknown:conditions.filter(c=>c.status==='unknown')};
}
