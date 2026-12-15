import { MAIN_SKILL_DETAILS } from './skill-details-data.js';
import { UNLOCKS } from './catalog.js';
import { berriesPerHelp } from './math.js';
export const SPECIALTY_LABELS={Berries:'树果',Ingredients:'食材',Skills:'技能',All:'复合'};
export const SPECIALTY_ICONS={Berries:'img/mainskill/berries.png',Ingredients:'img/mainskill/ingredients.png',Skills:'img/mainskill/strength.png',All:'img/mainskill/versatile.png'};
export function berryDetails(catalog,profile){
  const species=catalog.pokemon.get(profile.speciesId),berry=catalog.berries.get(species?.berry);
  if(!berry)return null;
  const level=profile.level,skills=profile.subskills||[],hasBerrySkill=skills.includes('Berry Finding S');
  const known=level?hasBerrySkill||UNLOCKS.every((unlock,i)=>level<unlock||Boolean(skills[i])):!hasBerrySkill&&skills.length===5&&skills.every(Boolean);
  return {...berry,quantity:known?berriesPerHelp(catalog,profile,level||1):null,
    note:known?'':level?'请补齐已解锁的副技能。':'请先填等级。'};
}
const amount=n=>Number(n).toLocaleString('zh-CN',{maximumFractionDigits:2});
const singleEffect={
  'Ingredient Magnet S':n=>'随机获得 '+n+' 个食材。',
  'Charge Energy S':n=>'回复自身 '+n+' 点活力。',
  'Charge Strength S':n=>'卡比兽的能量增加 '+n+'。',
  'Charge Strength M':n=>'卡比兽的能量增加 '+n+'。',
  'Dream Shard Magnet S':n=>'获得 '+n+' 个梦之碎片。',
  'Energizing Cheer S':n=>'随机为一名队员回复 '+n+' 点活力。',
  'Energy for Everyone S':n=>'全队各回复 '+n+' 点活力。',
  'Extra Helpful S':n=>'随机让一名队员立即帮忙 '+n+' 次。',
  'Skillful Help S':n=>'随机让一名队员帮忙 '+n+' 次，有机会额外发动 1 次主技能。',
  'Cooking Power-Up S':n=>'下次料理的锅容量增加 '+n+' 个。',
  'Tasty Chance S':n=>'料理大成功概率提高 '+n+' 个百分点。'
};
export function mainSkillDetails(catalog,profile){
  const species=catalog.pokemon.get(profile.speciesId),id=species?.mainSkill,skill=catalog.data.mainSkills[id],meta=MAIN_SKILL_DETAILS[id];
  const level=profile.skillLevel,valid=Number.isInteger(level)&&level>=1&&level<=(meta?.maxLevel||8);
  const value=valid&&Array.isArray(skill?.values)?skill.values[level-1]:null;
  let description=meta?.description||'技能效果资料待补充。',valueText='';
  if(Number.isFinite(value)){
    const n=amount(value);
    if(singleEffect[id])description=singleEffect[id](n);
    else if(id==='Charge Strength S (Random)')description='平均增加 '+n+' 点能量。';
    else if(id==='Dream Shard Magnet S (Random)')description='平均获得 '+n+' 个梦之碎片。';
    else if(id.startsWith('Ingredient Magnet')||id==='Cooking Assist S (Bulk Up)')valueText='基础食材 +'+n+' 个';
    else if(id.startsWith('Charge Energy'))valueText='自身活力 +'+n;
    else if(id.startsWith('Energy for Everyone'))valueText='全队基础活力 +'+n;
    else if(id.startsWith('Energizing Cheer'))valueText='每个目标基础活力 +'+n;
    else if(id.startsWith('Cooking Power-Up')||id==='Cooking Advance S (Mystical Fire)')valueText='下次料理锅位 +'+n;
    else if(id.startsWith('Dream Shard'))valueText='梦之碎片 +'+n;
    else if(id==='Berry Burst'||id==='Berry Burst (Disguise)')valueText='自身树果 +'+n;
    else if(id==='Charge Strength M (Bad Dreams)'||id==='Berry Zone (Psystrike)')valueText='基础能量 +'+n;
  }
  const range=valid&&meta?.ranges?.[level-1];
  let detail=meta?.detail||'';
  if(range){
    const span=range.map(amount).join('～');
    detail=id==='Charge Strength S (Random)'?'每次增加 '+span+' 点能量。':'每次获得 '+span+' 个梦之碎片。';
  }
  return {name:skill?.name||id||'未确认',icon:meta?.icon||null,description,valueText,detail,level,
    levelNote:level&&!valid?'该技能最高 Lv.'+(meta?.maxLevel||8):''};
}
