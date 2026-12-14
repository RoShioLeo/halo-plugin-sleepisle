import {UNLOCKS,INGREDIENT_UNLOCKS} from './catalog.js';
import {evolutionEligibility} from './evolution-advice.js';
import {evolutionTargets,evolveProfile} from './evolution.js';
import {grade,production,profileAtLevel} from './math.js';
import {MAIN_SKILL_DETAILS} from './skill-details-data.js';

export const TRAINING_LEVEL_CAP=70;
export const TRAINING_LABELS={priority:'优先培养',use:'可上阵',keep:'保留观察'};
const SKILL_ROLES={teamEnergy:'全队回活力',randomEnergy:'回复活力',selfEnergy:'自身续航',ingredients:'补食材',
  strength:'增加能量',pot:'料理扩锅',helps:'帮忙支援',shards:'获取梦之碎片'};

export function trainingContext(catalog,{profiles=[],currentTeam=[],settings={},plans=[],inventory={},dishType}={}){
  const goals=new Set(),target=catalog.recipes.get(settings.mealTargetId);
  const addMissing=(recipe,servings=1)=>{
    for(const item of recipe?.ingredients||[])if((inventory[item.id]||0)<item.quantity*servings)goals.add(item.id);
  };
  if(target?.type===dishType)addMissing(target);
  for(const plan of plans)addMissing(catalog.recipes.get(plan.recipeId),plan.servings);
  const peers=profiles.map(profile=>({profile,report:production(catalog,profile,settings)})).filter(x=>x.report.available);
  return {settings,goals,peers,currentTeam};
}

function roleFor(catalog,p,context){
  const species=catalog.pokemon.get(p.speciesId);
  const specialty=species.specialty==='All'?(context.settings.teamMode==='berries'?'Berries':
    context.settings.teamMode==='ingredients'?'Ingredients':'Skills'):species.specialty;
  if(specialty==='Berries'){
    const berry=catalog.berries.get(species.berry);
    return {metric:'berry',id:berry.id,name:berry.name};
  }
  if(specialty==='Ingredients'){
    const slots=catalog.ingredientSlots(p,TRAINING_LEVEL_CAP).filter(x=>x.id);
    const focus=slots.find(x=>context.goals.has(x.id))||slots.find(x=>x.id==='tail')||slots[0];
    const name=focus?catalog.ingredients.get(focus.id).name:'食材';
    return {metric:'ingredient',id:focus?.id,name};
  }
  const skill=catalog.data.mainSkills[species.mainSkill],kind=skill?.kind;
  const name=skill?.name||'主技能';
  return {metric:'skill',id:SKILL_ROLES[kind]?kind:species.mainSkill,name:SKILL_ROLES[kind]||name};
}

function contribution(report,role){
  if(!report.available)return null;
  if(role.metric==='berry')return report.berryEnergy;
  if(role.metric==='ingredient')return report.ingredients[role.id]||0;
  return report.triggers*(Number.isFinite(report.effect.amount)?report.effect.amount:1);
}

function suppliesRole(catalog,profile,report,role){
  if(role.metric==='ingredient')return (report.ingredients[role.id]||0)>0;
  const species=catalog.pokemon.get(profile.speciesId);
  if(role.metric==='berry')return species.berry===role.id;
  const kind=catalog.data.mainSkills[species.mainSkill]?.kind;
  return (SKILL_ROLES[kind]?kind:species.mainSkill)===role.id;
}

function usefulSubskill(skill,role){
  const effects=skill.effects;
  return effects.speed||effects.helpingBonus||
    (role.metric==='berry'&&effects.berries)||
    (role.metric==='ingredient'&&(effects.ingredient||effects.carry))||
    (role.metric==='skill'&&(effects.skill||effects.skillLevel||effects.carry));
}

function nextMilestone(catalog,p,role,settings,currentOutput){
  const candidates=[];
  if(role.metric==='ingredient'){
    for(const slot of catalog.ingredientSlots(p,TRAINING_LEVEL_CAP)){
      if(slot.unlock>p.level&&slot.id===role.id)candidates.push({level:slot.unlock,detail:'解锁食材槽',slot});
    }
  }
  for(const [index,id] of p.subskills.entries()){
    const level=UNLOCKS[index],skill=catalog.subskills.get(id);
    if(level>p.level&&level<=TRAINING_LEVEL_CAP&&skill&&usefulSubskill(skill,role)){
      candidates.push({level,detail:'解锁'+skill.name});
    }
  }
  return candidates.sort((a,b)=>a.level-b.level).find(({level})=>{
    if(role.metric!=='ingredient')return true;
    const after=contribution(production(catalog,profileAtLevel(catalog,p,level),settings),role);
    return after===null||after>=currentOutput-1e-6;
  })||null;
}

function directEvolutions(catalog,p,confirmedTargets){
  const source=catalog.pokemon.get(p.speciesId);
  return evolutionTargets(catalog,p).filter(s=>s.evolutionCount===source.evolutionCount+1).map(species=>({
    species,profile:evolveProfile(catalog,p,species.id),
    eligibility:evolutionEligibility(catalog,p,species.id,{confirmedTargets})
  })).filter(x=>!x.eligibility.conditions.some(c=>c.kind==='gender'&&c.status==='missing'));
}

function evolutionStep(catalog,p,role,context,routes){
  if(!routes.length)return null;
  if(routes.length>1){
    const team=context.peers.filter(({profile})=>context.currentTeam.includes(profile.id));
    const lacksHealer=team.length===5&&!team.some(({report})=>report.effect.kind==='teamEnergy');
    const wanted=lacksHealer?'teamEnergy':context.settings.teamMode==='ingredients'?'ingredients':null;
    const option=wanted&&routes.find(({species})=>catalog.data.mainSkills[species.mainSkill]?.kind===wanted);
    return {kind:'choose',action:'选择进化方向',note:option?'考虑'+option.species.name:null};
  }
  const next=routes[0],{species,eligibility}=next,name=species.name;
  const targetRole=roleFor(catalog,next.profile,context);
  const changesPurpose=targetRole.metric!==role.metric||(role.metric!=='ingredient'&&targetRole.id!==role.id);
  if(changesPurpose)return {kind:'choose',action:'确认进化用途',note:'进化为'+name+'后'+targetRole.name};
  if(!eligibility.known)return {kind:'check',action:'核对进化条件',note:'进化为'+name};

  // Compare the same role at real, reachable checkpoints. The appraisal tab does not enter this calculation.
  const first=Math.max(p.level,eligibility.level||1);
  const levels=[...new Set([first,...INGREDIENT_UNLOCKS,...UNLOCKS])]
    .filter(level=>level>=first&&level<=TRAINING_LEVEL_CAP).sort((a,b)=>a-b);
  const settings={...context.settings,favorites:[],areaBonus:0,expert:null,goodCamp:false};
  const comparisons=[];
  for(const level of levels){
    const base=profileAtLevel(catalog,p,level);
    const before=contribution(production(catalog,base,settings),role);
    const after=contribution(production(catalog,evolveProfile(catalog,base,species.id),settings),role);
    if(before!==null&&after!==null)comparisons.push({level,delta:after-before});
  }
  const useful=comparisons.find((x,i)=>x.delta>1e-6&&comparisons.slice(i+1).every(y=>y.delta>=-1e-6));
  if(!useful){
    const loss=comparisons.find(x=>x.delta< -1e-6);
    const lostUse=role.metric==='berry'?role.name+'的能量':role.metric==='ingredient'?role.name+'产量':role.name+'效果';
    return {kind:'hold',action:'保留当前形态',note:loss?'Lv.'+loss.level+' 进化会降低'+lostUse:null};
  }
  const materials={candy:eligibility.candy,items:eligibility.items};
  const evolution={kind:'evolve',materials},target='进化为'+name;
  if(useful.level>p.level)return {...evolution,level:useful.level,action:'升至 Lv.'+useful.level,note:target};
  const condition=eligibility.conditions.find(c=>c.status!=='met'&&c.kind!=='materials');
  if(condition){
    const action=condition.kind==='sleep'&&condition.status==='missing'?'累计共眠 '+condition.text.replace('共同睡眠 ',''):
      condition.kind==='time'?'等到 '+condition.text.replace('当地 ',''):'核对'+condition.text;
    return {...evolution,action,note:target};
  }
  return {...evolution,action:target};
}

export function skillUpgrades(catalog,p){
  const species=catalog.pokemon.get(p.speciesId),id=species.mainSkill;
  const max=MAIN_SKILL_DETAILS[id]?.maxLevel??catalog.data.mainSkills[id]?.values?.length??null;
  const sub=[];
  for(const [index,from] of p.subskills.entries()){
    const to=from?.replace(/ [SM]$/,match=>match===' S'?' M':' L');
    if(!to||to===from||!catalog.subskills.has(to)||p.subskills.includes(to))continue;
    sub.push({level:UNLOCKS[index],from:catalog.subskills.get(from).name,to:catalog.subskills.get(to).name,
      unlocked:p.level!=null&&p.level>=UNLOCKS[index]});
  }
  const complete=p.level!=null&&UNLOCKS.every((level,i)=>p.level<level||Boolean(p.subskills[i]));
  return {main:{level:p.skillLevel,max},sub,complete};
}

export function trainingAdvice(catalog,p,context=trainingContext(catalog),{confirmedTargets=[]}={}){
  const {settings,peers,currentTeam}=context,role=roleFor(catalog,p,context);
  const upgrades=skillUpgrades(catalog,p),routes=directEvolutions(catalog,p,confirmedTargets);
  const report=production(catalog,p,settings),onTeam=p.id&&currentTeam.includes(p.id);
  if(!report.available){
    const available=catalog.pokemon.get(p.speciesId).available;
    return {tier:'missing',role,upgrades,routes,missing:report.missing,action:available?'补齐资料':'图鉴参数待补',
      note:available?report.missing.slice(0,3).join('、'):null};
  }

  const output=contribution(report,role),compareAt=new Map();
  const peer=peers.find(({profile,report:other})=>{
    if(profile.id===p.id||profile.eligible===false||!suppliesRole(catalog,profile,other,role))return false;
    const amount=contribution(other,role);
    if(amount<=output+1e-6)return false;
    if(profile.level<=p.level)return true;
    if(!compareAt.has(profile.level))compareAt.set(profile.level,contribution(production(catalog,profileAtLevel(catalog,p,profile.level),settings),role));
    const later=compareAt.get(profile.level);
    return later===null?currentTeam.includes(profile.id):later<=amount+1e-6;
  });
  const threshold=settings.threshold??80,milestone=nextMilestone(catalog,p,role,settings,output);
  const scoreLevels=[25,...(role.metric==='ingredient'?[30,60]:[50]),TRAINING_LEVEL_CAP];
  const scores=scoreLevels.map(level=>grade(catalog,p,level,threshold))
    .filter(g=>g.available).map(g=>g.scores[role.metric]);
  const meetsLine=scores.some(score=>score!=null&&score>=threshold);
  const teamHasRole=peers.some(({profile,report})=>currentTeam.includes(profile.id)&&suppliesRole(catalog,profile,report,role));
  const fillsNeed=!teamHasRole&&(role.metric==='ingredient'&&context.goals.has(role.id)||
    role.metric==='skill'&&role.id==='teamEnergy'&&currentTeam.length===5);
  const tier=(!peer&&(meetsLine||fillsNeed))?'priority':
    (onTeam||!peer&&output>0&&(role.metric!=='berry'||(settings.favorites||[]).includes(role.id)))?'use':'keep';
  const evolution=evolutionStep(catalog,p,role,context,routes);
  const levelStep=milestone?{action:'升至 Lv.'+milestone.level,note:milestone.detail,slot:milestone.slot}:null;
  const main=upgrades.main,waitingForSkillLevel=p.subskills.some((id,i)=>
    UNLOCKS[i]>p.level&&UNLOCKS[i]<=TRAINING_LEVEL_CAP&&catalog.subskills.get(id)?.effects.skillLevel);
  const improvingMain=role.metric==='skill'&&main.level&&main.max&&main.level<main.max;
  const seedAdvice=improvingMain&&(evolution?.kind==='evolve'||evolution?.kind==='choose')?'确定进化后再用种子':
    improvingMain&&waitingForSkillLevel?'解锁技能等级提升后再用种子':null;

  let next;
  if(tier==='keep')next={action:'暂缓培养',note:peer?'同用途已有'+(peer.profile.nickname||catalog.pokemon.get(peer.profile.speciesId).name):null};
  else if(evolution&&tier==='priority')next=evolution;
  else if(tier==='priority'&&improvingMain&&!seedAdvice&&(onTeam||fillsNeed))next={action:'将主技能升至 Lv.'+(main.level+1)};
  else if(tier==='priority'&&levelStep)next=levelStep;
  else next={action:onTeam?'积累睡眠经验':'加入队伍'};
  return {tier,role,upgrades,routes,evolution,seedAdvice,fillsNeed,...next,
    later:next===evolution&&evolution.kind==='evolve'&&milestone?.level>(evolution.level??p.level)?milestone:null};
}
