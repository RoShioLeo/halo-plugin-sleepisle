import {calendarTime} from './calendar-time.js';
import {ISLANDS} from './islands-data.js';

const specialties = ['Berries','Ingredients','Skills','All'];
const types = {
  normal:'一般',fire:'火',water:'水',electric:'电',grass:'草',ice:'冰',fighting:'格斗',
  poison:'毒',ground:'地面',flying:'飞行',psychic:'超能力',bug:'虫',rock:'岩石',
  ghost:'幽灵',dragon:'龙',dark:'恶',steel:'钢',fairy:'妖精'
};
const berries = new Set(['persim','leppa','oran','grepa','durin','rawst','cheri','chesto','figy',
  'pamtre','mago','lum','sitrus','bluk','yache','wiki','belue','pecha']);
const multiplier = value => Number.isFinite(value) && value > 1 && value <= 3;
const increase = limit => value => Number.isSafeInteger(value) && value > 0 && value <= limit;
const helperEffects = {
  skillTriggerMultiplier:multiplier, skillLevelBonus:increase(7), ingredientBonus:increase(5),
  berryBonus:increase(5), carryBonus:increase(50), carryMultiplier:multiplier, extraIngredient:increase(5)
};
const fieldEffects = {
  cookingMultiplier:multiplier, potMultiplier:multiplier, potBonus:increase(99),
  shardMultiplier:multiplier, skillIngredientMultiplier:multiplier,
  favoriteBerry:value=>berries.has(value), mainBerry:value=>berries.has(value),
  dishType:value=>['curry','salad','dessert','all'].includes(value),
  recipeIngredientMultiplier:multiplier, fillerIngredientMultiplier:multiplier
};
const byIngredient = new Set(['extraIngredient','recipeIngredientMultiplier','fillerIngredientMultiplier']);

function periodRange(period) {
  const start=calendarTime(period?.startsAt,period?.timeBasis);
  let end=calendarTime(period?.endsAt,period?.timeBasis);
  if(start===null||end===null||end<=start||end-start>400*86400000)return null;
  // The site publishes both 03:59 and 03:59:59 for the same inclusive game-day end.
  if (/T\d{2}:59Z?$/.test(period.endsAt)) end+=60000;
  else if (/:\d{2}:59Z?$/.test(period.endsAt)) end+=1000;
  return {start,end};
}

function ruleTargets(rule) {
  if (rule.scope==='field') return !rule.pokemonType && !rule.specialties ? ['field'] : [];
  if (rule.scope!==undefined) return [];
  if (rule.pokemonType!==undefined) {
    return !rule.specialties && typeof rule.pokemonType==='string' && Object.hasOwn(types,rule.pokemonType)
      ? [rule.pokemonType] : [];
  }
  if (!Array.isArray(rule.specialties) || !rule.specialties.every(name=>specialties.includes(name))) return [];
  return [...new Set(rule.specialties)];
}

export function normalizeTeamRules(raw) {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0,12).flatMap(rule=>{
    if (typeof rule?.id!=='string' || typeof rule.label!=='string' || !rule.label.trim() ||
      !Array.isArray(rule.islands) || !Array.isArray(rule.periods) || !Array.isArray(rule.modifiers)) return [];
    if (!rule.islands.every(id=>ISLANDS.some(island=>island.id===id))) return [];
    const targets=ruleTargets(rule);
    const periods=rule.periods.slice(0,16).map(periodRange).filter(Boolean);
    const allowed=rule.scope==='field'?fieldEffects:helperEffects;
    const modifiers=rule.modifiers.slice(0,12).flatMap(item=>{
      if (!Object.hasOwn(allowed,item?.type) || !allowed[item.type](item.value)) return [];
      const {type,value,ingredient}=item;
      if (!byIngredient.has(type)) return ingredient===undefined ? [{type,value}] : [];
      return typeof ingredient==='string' && /^[a-z]{2,20}$/.test(ingredient) ? [{type,value,ingredient}] : [];
    });
    if (!targets.length || !periods.length || !modifiers.length) return [];
    return [{id:rule.id,label:rule.label.slice(0,40),islands:[...rule.islands],targets,periods,modifiers}];
  });
}

export function activeTeamRules(feed,islandId,now=new Date()) {
  const effects={},labels=new Set(),conflicts=new Set();
  for (const event of feed?.enabled ? feed.events||[] : []) {
    for (const rule of event.teamRules||[]) {
      if (rule.islands.length && !rule.islands.includes(islandId)) continue;
      if (!rule.periods.some(period=>period.start<=+now && +now<period.end)) continue;
      labels.add(rule.label);
      for (const target of rule.targets) {
        const group=effects[target]??={};
        for (const {type,value,ingredient} of rule.modifiers) {
          if (ingredient) {
            const quantities=group[type]??={};
            quantities[ingredient]=Math.max(value,quantities[ingredient]||0);
          } else if (typeof value==='number') group[type]=Math.max(value,group[type]||0);
          else if (group[type] && group[type]!==value) conflicts.add(type);
          else group[type]=value;
        }
      }
    }
  }
  for (const type of conflicts) delete effects.field[type];
  return {effects,labels:[...labels].sort()};
}

export function helperEventEffects(effects,species) {
  const specialty=effects?.[species.specialty],element=effects?.[species.type];
  if (!element) return specialty;
  if (!specialty) return element;
  const combined={...specialty};
  for (const [type,value] of Object.entries(element)) {
    if (type==='extraIngredient') {
      combined[type]={...specialty[type]};
      for (const [id,count] of Object.entries(value)) combined[type][id]=Math.max(combined[type][id]||0,count);
    } else combined[type]=Math.max(combined[type]||0,value);
  }
  return combined;
}

// Compute one temporary set of conditions for the current team, shortlist and final comparisons.
export function teamEventSettings(settings,activity,weekConfirmed=true) {
  const result={...settings,teamEventEffects:activity.effects};
  const field=activity.effects.field;
  const forcedMain=settings.expert && field?.mainBerry;
  const guaranteed=forcedMain||field?.favoriteBerry;
  if (!guaranteed) return result;
  const chosen=weekConfirmed ? settings.favorites||[] : [];
  const others=chosen.filter(id=>id!==guaranteed);
  // Three incompatible choices usually belong to the preceding week. Never invent the two random berries.
  result.favorites=others.length>2 ? [guaranteed] : [...others,guaranteed];
  if (settings.expert) {
    const previous=settings.expert.mainBerry;
    const mainBerry=forcedMain || (weekConfirmed && result.favorites.includes(previous) ? previous : null);
    result.expert={...settings.expert,mainBerry};
  }
  return result;
}

const names={Berries:'树果专长',Skills:'技能专长',Ingredients:'食材专长',All:'复合专长'};
const descriptions={
  ingredientBonus:'每次食材帮忙 +',berryBonus:'每次树果帮忙 +',skillTriggerMultiplier:'主技能概率 ×',
  skillLevelBonus:'主技能等级 +',carryBonus:'持有上限 +',carryMultiplier:'持有上限 ×',
  potBonus:'锅容量 +',potMultiplier:'锅容量 ×',cookingMultiplier:'料理能量 ×',
  shardMultiplier:'主技能碎片 ×',skillIngredientMultiplier:'主技能食材 ×'
};
export function describeTeamEffects(effects,catalog) {
  const groups=new Map();
  for (const [target,values] of Object.entries(effects)) {
    const parts=[];
    for (const [type,value] of Object.entries(values)) {
      if (type==='favoriteBerry' && !values.mainBerry) parts.push('必定喜爱'+catalog.berries.get(value).name+'，另两种按本周设置');
      if (type==='mainBerry') parts.push('主树果为'+catalog.berries.get(value).name);
      if (byIngredient.has(type)) {
        for (const [id,n] of Object.entries(value)) {
          const food=catalog.ingredients.get(id);
          if (!food) continue;
          const suffix={extraIngredient:'额外 +',recipeIngredientMultiplier:'入谱能量 ×',fillerIngredientMultiplier:'追加能量 ×'};
          parts.push(food.name+suffix[type]+n);
        }
      }
      if (descriptions[type]) parts.push(descriptions[type]+value);
    }
    if (!parts.length) continue;
    const text=parts.join('、');
    if (!groups.has(text)) groups.set(text,[]);
    if (target!=='field') groups.get(text).push(names[target]||types[target]+'属性');
  }
  return [...groups].map(([text,targets])=>{
    const label=targets.length===4 && targets.every(name=>Object.values(names).includes(name)) ? '全体' : targets.join('、');
    return label ? label+' · '+text : text;
  }).join('。');
}
