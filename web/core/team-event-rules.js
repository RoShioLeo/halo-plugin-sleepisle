import {calendarTime} from './calendar-time.js';

const specialties=['Berries','Ingredients','Skills','All'];
const supported={
  skillTriggerMultiplier:value=>Number.isFinite(value)&&value>1,
  skillLevelBonus:value=>Number.isSafeInteger(value)&&value>0
};

function periodRange(period){
  const start=calendarTime(period?.startsAt,period?.timeBasis);
  const end=calendarTime(period?.endsAt,period?.timeBasis);
  if(start===null||end===null||end<=start||end-start>400*86400000)return null;
  // The official timestamp may specify the last second rather than the next boundary.
  return {start,end:/:\d{2}:59Z?$/.test(period.endsAt)?end+1000:end};
}

export function normalizeTeamRules(raw){
  if(!Array.isArray(raw))return [];
  return raw.slice(0,12).flatMap(rule=>{
    if(typeof rule?.id!=='string'||typeof rule.label!=='string'||!Array.isArray(rule.specialties)||
      !Array.isArray(rule.islands)||!Array.isArray(rule.periods)||!Array.isArray(rule.modifiers))return [];
    const targets=specialties.filter(name=>rule.specialties.includes(name));
    const periods=rule.periods.slice(0,16).map(periodRange).filter(Boolean);
    const modifiers=rule.modifiers.slice(0,12).filter(item=>Object.hasOwn(supported,item?.type)&&supported[item.type](item.value))
      .map(({type,value})=>({type,value}));
    const islands=rule.islands.filter(name=>typeof name==='string');
    return targets.length&&periods.length&&modifiers.length&&islands.length===rule.islands.length?
      [{id:rule.id,label:rule.label,islands,specialties:targets,periods,modifiers}]:[];
  });
}

export function activeTeamRules(feed,islandId,now=new Date()){
  const active=feed?.enabled?(feed.events||[]).flatMap(event=>event.teamRules||[]).filter(rule=>
    (!rule.islands.length||rule.islands.includes(islandId))&&rule.periods.some(period=>period.start<=+now&&+now<period.end)):[];
  const effects={};
  // All candidates and the baseline use the same snapshot. Identical bonuses take the largest value.
  for(const name of specialties){
    for(const type of Object.keys(supported)){
      const values=active.filter(rule=>rule.specialties.includes(name)).flatMap(rule=>rule.modifiers.filter(item=>item.type===type).map(item=>item.value));
      if(values.length)(effects[name]??={})[type]=Math.max(...values);
    }
  }
  const labels=[...new Set(active.map(rule=>rule.label))].sort();
  return {effects,labels};
}
