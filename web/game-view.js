import { UNLOCKS,INGREDIENT_UNLOCKS } from './core/catalog.js';
import {createGrowthView,keepLabel} from './growth-view.js';
import {compareGrowth,KEEP_LABELS} from './core/growth.js';
import {searchTerms} from './core/search.js';
import {chevronRightIcon,loadingDots} from './icons.js';
import {lineGrade} from './core/evolution-grade.js';
import { actualFrequency,carryCapacity } from './core/math.js';
import {calendarIcon} from './core/calendar.js';
import {describeTeamEffects} from './core/team-event-rules.js';
import { potCapacity,reserveInventory,DISH_TYPES,mixedRecipe } from './core/food.js';
import {mealWindow} from './core/meal-planner.js';
import { mainSkillDetails,berryDetails,SPECIALTY_LABELS,SPECIALTY_ICONS } from './core/pokemon-details.js';
import { specialtyBadge,ingredientCount,emptyState } from './picker.js';
import {recipeSupplyDialog} from './recipe-supply-view.js';
import {EVOLUTION_ITEM_NAMES} from './core/evolution-advice.js';
import {EVOLUTION_CANDY_ART,EVOLUTION_ITEM_ART} from './core/evolution-material-data.js';
import {createEvolutionView} from './evolution-view.js';
import {TRAINING_LABELS,TRAINING_LEVEL_CAP} from './core/training-advice.js';
import {currentForecast,forecastSettings} from './core/week.js';
import {MEAL_STRATEGIES} from './core/meal-strategy.js';
import {reservationStatus} from './core/single-meal.js';
import {inventoryTime,preparationState} from './core/preparation.js';

const clockFormat=new Intl.DateTimeFormat('zh-CN',{hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const dateFormat=new Intl.DateTimeFormat('zh-CN',{month:'numeric',day:'numeric'});
export const mealStrategyHelp={
  balanced:'整周能量相近时，优先练级，可指定目标菜谱。',
  energy:'优先提高整周总能量，略偏向周日。',
  even:'优先练等级低、本周做得少的菜谱。',
  target:'优先让目标菜谱获得更多经验。'
};
const filterEmpty=(forSearch=true)=>'<div class="filter-empty"'+(forSearch?' data-filter-empty hidden':'')+'>'+emptyState('img/mainskill/helps.png','无匹配结果')+'</div>';
// Report only the portion that would still be in the bag after the recipe itself.
export function exhaustedExtras(meal) {
  if(!meal?.ok||meal.cooked)return [];
  return Object.entries(meal.extra).filter(([id,n])=>n>0&&meal.remaining[id]===0);
}
export function subskillTone(id){
  if(!id)return '';
  if(id.includes('Bonus')||id==='Berry Finding S'||id==='Skill Level Up M')return 'gold';
  return id==='Skill Level Up S'||id.endsWith('M')||id.endsWith('L')?'blue':'';
}
// Team and research bonuses without a numeric rate in the production model.
const bonusLabels=new Map([
  ['Helping Bonus','+5%'],['Sleep EXP Bonus','+14%'],
  ['Research EXP Bonus','+9%'],['Dream Shard Bonus','+6%']
]);
function subskillAmount(skill){
  if(!skill)return '';
  const fx=skill.effects;
  const rate=fx.speed??fx.ingredient??fx.skill??fx.energyBonus;
  if(rate!=null)return '+'+Math.round(rate*100)+'%';
  const quantity=fx.berries??fx.carry??fx.skillLevel;
  return quantity!=null?'+'+quantity:bonusLabels.get(skill.id)||'';
}
export function createGameViews(ctx) {
  const {e,image,monImage,select,number,input,checkbox,button,recipeChoices,help}=ctx;
  const growthView=createGrowthView(ctx);
  const icon=(name,cls='game-icon')=>image('img/mainskill/'+name+'.png','',cls);
  function memberContent(profile,role,name){
    const label='<span class="member-role">'+e(role)+'</span>';
    if(!profile)return label+'<span class="member-empty" aria-hidden="true">+</span>';
    return label+monImage(profile,'')+'<span class="member-name" title="'+e(name)+'">'+e(name)+'</span>'+
      '<small>Lv.'+(profile.level||'?')+'</small>';
  }
  const countWithName=(item,count)=>help(item.name,item.name+' ×'+count,ingredientCount(item,count,{showTitle:false}));
  const modal=(id,title,body,footer='',extra='')=>'<dialog id="'+id+'" class="game-dialog" aria-labelledby="'+id+'Title" '+extra+'><header class="dialog-heading"><h2 id="'+id+'Title">'+title+'</h2><button type="button" class="dialog-close" data-dialog-close aria-label="关闭'+title+'">×</button></header><div class="dialog-body">'+body+'</div><div class="dialog-actions">'+footer+'</div></dialog>';
  const toolDialog=(id,label)=>'<button type="button" class="tool-action" data-dialog="'+id+'" aria-haspopup="dialog">'+label+'</button>';
  const opener=(id,title,inside='',cls='')=>'<button type="button" class="game-entry '+cls+'" data-dialog="'+id+'" aria-haspopup="dialog">'+inside+'<span>'+title+'</span><span class="entry-arrow" aria-hidden="true">'+chevronRightIcon+'</span></button>';
  const foodTile=(x,attribute,value)=>{const label=x.name+(attribute==='data-minimum'?'最低保留':'库存'),id='bag-'+attribute+'-'+x.id;return '<label class="bag-slot" for="'+id+'" data-filter-text="'+e(x.name+' '+x.aliases.join(' '))+'">'+image(x.image,'','')+'<span>'+e(x.name)+'</span><span class="bag-count">'+ctx.countInput(id,label,value,0,9999,attribute+'="'+x.id+'" inputmode="numeric"')+'</span></label>';};
  const specialtyTag=s=>specialtyBadge({kind:s.specialty,label:SPECIALTY_LABELS[s.specialty]||'复合',icon:SPECIALTY_ICONS[s.specialty]});
  const berryLabel=(catalog,p)=>{const berry=berryDetails(catalog,p);return berry?'<span class="partner-card-berry">'+image(berry.image,'','')+'<span>'+e(berry.name)+'</span><b>×'+(berry.quantity??'—')+'</b></span>':'';};
  function boxFilterDialog(catalog,filters){
    const group=(title,name,items,selected)=>'<fieldset class="box-filter-group"><legend>'+title+'</legend><div class="box-filter-grid">'+
      [...items].map(({id,name:label,image:art})=>'<label class="box-filter-option"><input type="checkbox" name="'+name+'" value="'+e(id)+'"'+(selected.includes(id)?' checked':'')+'><span>'+image(art,'','')+'<span>'+e(label)+'</span></span></label>').join('')+'</div></fieldset>';
    const specialties=Object.entries(SPECIALTY_LABELS).map(([id,name])=>({id,name,image:SPECIALTY_ICONS[id]}));
    const body='<form id="boxFilterForm" class="box-filter-form"><div class="box-filter-basics">'+
      input('boxMinScore','Lv.30 评分 ≥',filters.minScore,'type="number" name="minScore" min="0" max="100" step="0.1" inputmode="decimal" placeholder="不限"')+
      '<label class="checkbox"><input type="checkbox" name="shiny"'+(filters.shiny?' checked':'')+'>只看异色</label></div>'+
      group('培养建议','growth',Object.entries(KEEP_LABELS).map(([id,name])=>({id,name})),filters.growth||[])+
      group('擅长','specialty',specialties,filters.specialties)+group('树果','berry',catalog.berries.values(),filters.berries)+
      group('食材槽','ingredient',catalog.ingredients.values(),filters.ingredients)+'</form>';
    return modal('boxFilterDialog','筛选伙伴',body,button('clear-box-filters','清除筛选','quiet')+
      '<button type="submit" form="boxFilterForm" class="primary">应用筛选</button>');
  }
  function berrySummary(catalog,p){
    const berry=berryDetails(catalog,p);if(!berry)return '';
    const explanation=berry.name+' · '+(berry.note||'每次普通帮忙的数量，含树果数量S，不含主技能。');
    return '<div class="frequency-summary"><span>树果 '+help(explanation,'树果数量说明')+'</span>'+
      '<strong title="'+e(berry.name)+'">'+image(berry.image,berry.name,'helping-berry')+'×'+(berry.quantity??'—')+'</strong></div>';
  }
  function mainSkillCard(catalog,p,readOnly=false){
    const skill=mainSkillDetails(catalog,p);
    const info=skill.detail?help(skill.detail,skill.name+'详情'):'';
    return '<div class="main-skill-card">'+image(skill.icon,'','game-icon')+
      '<div class="main-skill-copy"><div class="main-skill-heading"><strong>'+e(skill.name)+'</strong>'+info+'</div>'+
      '<p class="main-skill-effect">'+e(skill.description)+'</p>'+
      (skill.valueText?'<span class="main-skill-amount">'+e(skill.valueText)+'</span>':'')+
      (skill.levelNote?'<span class="main-skill-level-note">'+e(skill.levelNote)+'</span>':'')+
      '</div><div class="main-skill-control"><span>Lv.</span>'+(readOnly?(p.skillLevel||'—'):ctx.countInput('skillLevel','主技能等级',p.skillLevel,1,8))+'</div></div>';
  }
  function evolutionMaterials(catalog,speciesId,{candy,items},label='进化材料'){
    const chip=(name,count,sprite)=>countWithName({name,image:sprite?'img/evolution/'+sprite+'.png':null},count);
    const [candySpecies,candySprite]=EVOLUTION_CANDY_ART[speciesId]||[];
    const candyName=catalog.pokemon.get(candySpecies)?.name.replace(/[（(].*$/u,'');
    const pieces=[candy?chip(candyName?candyName+'的糖果':'糖果',candy,candySprite):'',
      ...Object.entries(items).map(([name,count])=>chip(EVOLUTION_ITEM_NAMES[name]||name,count,EVOLUTION_ITEM_ART[name]))].join('');
    return pieces?'<div class="evolution-materials">'+(label?'<span>'+e(label)+'</span>':'')+'<div class="ingredient-count-list">'+pieces+'</div></div>':'';
  }
  const evolutionDialog=createEvolutionView(ctx,{modal,materials:evolutionMaterials,specialtyTag});
  const trainingBadge=tier=>'<span class="training-badge" data-tier="'+tier+'">'+TRAINING_LABELS[tier]+'</span>';
  function trainingSkills(advice,skillIcon,partner){
    const {main,sub,complete}=advice.upgrades;
    const mainLevels=main.level==null?'填写等级':main.max==null?'核对上限':main.level>=main.max?'Lv.'+main.level+' · 已满级':
      '<span aria-label="从 '+main.level+' 级升至 '+main.max+' 级">Lv.'+main.level+chevronRightIcon+'Lv.'+main.max+'</span>';
    const row=({level,from,to})=>{
      const skillName=from.slice(0,-1),sameSkill=skillName===to.slice(0,-1)&&/[SML]$/.test(from)&&/[SML]$/.test(to);
      return '<li><span>Lv.'+level+'</span><strong>'+(sameSkill?e(skillName)+' '+e(from.at(-1))+chevronRightIcon+e(to.at(-1)):e(from)+chevronRightIcon+e(to))+'</strong></li>';
    };
    const unlocked=sub.filter(item=>item.unlocked),later=sub.filter(item=>!item.unlocked&&item.level<=TRAINING_LEVEL_CAP);
    const empty=complete?'当前无可强化项':partner.level?'核对已解锁副技能':'填写宝可梦等级';
    const tips=advice.growth?.seed;
    const now=unlocked.length?'<ul class="training-upgrades">'+unlocked.map(row).join('')+'</ul>':'<p class="metadata">'+empty+'</p>';
    const hint=!complete&&unlocked.length?'核对已解锁副技能':unlocked.length>1?'随机强化一项':'';
    const body='<section class="training-skill-panel"><div class="training-skill-line"><h3>'+image(skillIcon,'','game-icon')+'主技能</h3><strong>'+mainLevels+'</strong></div>'+
      (tips||advice.seedAdvice?'<p class="metadata">'+e(tips?.mainTip||advice.seedAdvice)+'</p>':'')+'</section><section class="training-skill-panel"><h3>副技能</h3>'+(tips?'<p class="metadata">'+e(tips.subTip)+'</p>':'')+now+
      (hint?'<p class="metadata">'+e(hint)+'</p>':'')+(later.length?'<details class="plain"><summary>查看未解锁项</summary><ul class="training-upgrades">'+later.map(row).join('')+'</ul></details>':'')+'</section>';
    return modal('trainingSkills','技能强化',body,'<button type="button" class="primary" data-dialog-close>完成</button>');
  }
  function skills(catalog,p){
    const options=[...catalog.subskills.values()];
    return '<div class="skill-ribbon">'+p.subskills.map((id,i)=>{
      const level='Lv.'+UNLOCKS[i],name=id?catalog.subskills.get(id).name:'未选择';
      const locked=p.level&&p.level<UNLOCKS[i];
      const label=e(name).replace(/(提升[SML]|奖励)$/,'<span>$1</span>');
      return select('sub'+i,level+' 副技能',options,id||'',{hidden:true})+
        '<button type="button" class="skill-tag '+subskillTone(id)+(locked?' is-locked':'')+'" data-picker="sub'+i+
        '" aria-label="编辑 '+level+' 副技能，'+e(name)+(locked?'，未解锁':'')+'" aria-haspopup="dialog">'+
        '<small>'+level+'</small><span class="skill-name">'+label+'</span></button>';
    }).join('')+'</div>';
  }
  function ingredientRoute(catalog,p){return '<span class="mini-route">'+catalog.ingredientSlots(p).map(x=>'<span class="'+(!x.active?'is-locked':'')+'" title="Lv.'+x.unlock+' · '+e(x.id?catalog.ingredients.get(x.id).name:'未选择')+'"><small>Lv.'+x.unlock+'</small>'+(x.id?ingredientCount(catalog.ingredients.get(x.id),x.count):'<b>?</b>')+'</span>').join('')+'</span>';}
  function readyReservations(){
    const {catalog,state,foodDraft}=ctx.read();
    const statuses=reservationStatus(catalog,state,foodDraft);
    const ready=state.plans.filter(plan=>plan.id!==foodDraft.currentPlanId&&statuses.get(plan.id)?.ready);
    const cards=ready.slice(0,2).map(plan=>{
      const recipe=catalog.recipes.get(plan.recipeId),status=statuses.get(plan.id);
      return '<div class="ready-reservation">'+image(recipe.image,'','')+
        '<span class="choice-copy"><strong>'+e(recipe.name)+'</strong><small>'+(status.projected?'预计可做':'可做一份')+'</small></span>'+
        button('use-plan','使用预留','reserve-use','data-id="'+e(plan.id)+'" aria-label="使用预留 '+e(recipe.name)+'"')+'</div>';
    }).join('');
    return cards+(ready.length>2?'<button type="button" class="quiet" data-dialog="reserveDialog" aria-haspopup="dialog">另有 '+(ready.length-2)+' 项预留可做</button>':'');
  }
  function reservePlanCards(changes={}){
    const {catalog,state,foodDraft}=ctx.read(),editing=Object.keys(changes).length>0;
    const preview=editing?{...state,minimum:{...state.minimum,...changes}}:state;
    const readiness=reservationStatus(catalog,preview,foodDraft);
    const gaps=Object.entries(reserveInventory(catalog,state.inventory,state.plans,preview.minimum).missing);
    const summary=gaps.length?'<div class="reserve-gaps"><small>按当前背包，全部预留还缺</small><div>'+
      gaps.map(([id,n])=>ingredientCount(catalog.ingredients.get(id),n)).join('')+'</div></div>':'';
    return state.plans.map(plan=>{
      const recipe=catalog.recipes.get(plan.recipeId),info=readiness.get(plan.id);
      const missing=Object.entries(info.missing||{}).map(([id,n])=>catalog.ingredients.get(id).name+' ×'+n).join('、');
      const detail=info.ready?(info.projected?'预计可做':'可做一份'):info.reason||'缺 '+missing+(info.hours==null?'':' · 约 '+info.hours+' 小时');
      const use=info.ready?button('use-plan',editing?'保存并使用':'使用预留','reserve-use','data-id="'+e(plan.id)+'" aria-label="使用预留 '+e(recipe.name)+'"'):'';
      return '<article class="reserve-plan-card">'+button('remove-plan','×','quiet reserve-plan-remove','data-id="'+e(plan.id)+'" aria-label="移除'+e(recipe.name)+'预留"')+
        image(recipe.image,'','')+'<h3>'+e(recipe.name)+'</h3><b>× '+plan.servings+'</b><small>'+e(detail)+'</small>'+use+'</article>';
    }).join('')+'<button type="button" class="reserve-plan-add" data-dialog="reservePlanDialog" aria-haspopup="dialog"><span aria-hidden="true">+</span><strong>添加预留</strong></button>'+summary;
  }
  function mealStrategyFields(state){
    const target=state.settings.mealTargetId;
    const targetId=ctx.read().catalog.recipes.get(target)?.type===state.dishType?target:'';
    const selected=state.settings.mealStrategy;
    const strategy=selected==='target'&&!targetId?'balanced':selected;
    const options=Object.entries(MEAL_STRATEGIES).map(([id,label])=>'<option value="'+id+'"'+(strategy===id?' selected':'')+'>'+label+'</option>').join('');
    const description=mealStrategyHelp[strategy];
    return '<div class="meal-strategy-settings"><div class="field"><span class="field-caption"><label for="mealStrategy">规划策略</label>'+help(description,'规划策略说明')+'</span><select id="mealStrategy">'+options+'</select></div>'+
      '<div id="mealTargetField"'+(['balanced','target'].includes(strategy)?'':' hidden')+'>'+select('mealTarget','目标菜谱',[{id:'',name:'未指定'},...recipeChoices(state.dishType,false)],targetId)+'</div></div>';
  }
  function foodMealRecipe(mealLabel){
    const {state,foodDraft,recommendedRecipeId}=ctx.read();
    const recipes=recipeChoices(state.dishType).map(recipe=>({...recipe,recommended:recipe.id===recommendedRecipeId}));
    return select('mealRecipe',mealLabel+'料理',[{id:'auto',name:'推荐料理'},...recipes],foodDraft.mealRecipe);
  }
  function foodTiming(timing,now){
    const {catalog,state}=ctx.read(),recorded=inventoryTime(state),forecast=currentForecast(catalog,state);
    const minutes=Math.round(timing.hours*60),hours=Math.floor(minutes/60),rest=minutes%60;
    const duration=[hours&&hours+' 小时',rest&&rest+' 分钟'].filter(Boolean).join(' ')||'0 分钟';
    const start=recorded===null?'背包未更新，从现在算起':'背包更新于 '+dateFormat.format(recorded)+' '+clockFormat.format(recorded);
    const prediction=forecast.available&&timing.hours?'预测时长 '+duration:'仅用现有库存';
    const slot=timing.previousMeal?'previous':timing.laterMeal?'next':'current';
    const target=mealWindow(timing.at);
    const mealLabel={previous:'上一餐',current:'本餐',next:'下一餐'}[slot];
    return {
      clock:clockFormat.format(timing.at),
      date:dateFormat.format(target.start)+' '+target.label,
      help:start+'\n'+(timing.previousMeal?'上一餐仅用现有库存':prediction),
      slot,mealLabel,
      capacity:potCapacity(preparationState(catalog,state,{forecastAt:timing.at},now).settings).total,
      supply:ctx.weekViews.supply(timing.hours,forecast)
    };
  }
  return {
    modal,readyReservations,reservePlanCards,foodMealRecipe,foodTiming,
    gradeSummary(g,advice){
      const {draft,state,catalog}=ctx.read(),species=catalog.pokemon.get(draft.speciesId);
      const scored=g.available&&g.score!=null;
      const missing=[...new Set([...(g.missing||[]),...(advice?.missing||[])])];
      const singleIssue=!g.available&&missing.length===1;
      let description='待补资料';
      if(singleIssue)description=missing[0];
      if(g.available)description=!scored?'按用途比较':g.score>=state.settings.threshold?'建议留用':'低于留用线';
      const reason=missing.length>1&&missing.every(text=>text.startsWith('缺少'))
        ? '缺少'+missing.map(text=>text.slice(2)).join('、')
        : missing.join('、');
      const issues=reason&&!singleIssue?'<p class="grade-missing">'+e(reason)+'</p>':'';
      if(advice?.growth&&advice.growth.kind!=='missing')description=advice.growth.kind==='wait'?'先观望':'建议留用';
      const level=g.level===draft.level?'Lv.'+g.level:'预览 Lv.'+g.level;
      const dex='No.'+String(species.dex).padStart(3,'0');
      return '<button type="button" class="grade-summary" data-picker="species" aria-haspopup="dialog">'+monImage(draft,'')+
        '<span class="grade-subject"><span><strong>'+e(draft.nickname||species.name)+'</strong><small>'+dex+'</small></span>'+
        '<small>'+level+' · '+e(SPECIALTY_LABELS[species.specialty]||'复合')+'</small></span>'+
        '<span class="grade-verdict'+(!scored||g.score<state.settings.threshold?' below':'')+'">'+(scored?'<strong>'+ctx.fmt(g.score,1)+'</strong>':'')+'<span>'+e(description)+'</span></span>'+
        '<span class="visually-hidden">更换宝可梦</span>'+chevronRightIcon+'</button>'+issues;
    },
    trainingPage(partner,advice,plans=[],filter='all',selected=false){
      const {catalog,state}=ctx.read();
      const heading='<div class="game-topline grow-heading"><h2>培养清单'+help('默认先看离关键提升不超过 5 级的伙伴。同类建议优先看预计用糖少的。点开成长路线可查产出和花费','培养排序说明')+'</h2>';
      if(!partner)return heading+'</div>'+emptyState('img/misc/box.png','盒子暂无伙伴','<button type="button" class="primary" data-page="box">前往盒子</button>');
      const species=catalog.pokemon.get(partner.speciesId);
      const picker='<button type="button" class="picture-choice" data-action="view-profile" data-id="'+e(partner.id)+'" aria-haspopup="dialog">'+
        monImage(partner,'')+'<span class="choice-copy"><strong>'+e(partner.nickname||species.name)+'</strong>'+
        '<small>Lv.'+(partner.level||'—')+' · '+e(SPECIALTY_LABELS[species.specialty]||'复合')+'</small></span><span class="choice-action">查看资料</span>'+chevronRightIcon+
        '</button>';
      const roster=growthView.roster(plans,partner.id,filter);
      const back='<button type="button" class="tool-action grow-back" data-growth-back>'+chevronRightIcon+'清单</button>';
      return '<div class="growth-board'+(selected?' has-selection':'')+'">'+heading+back+'</div>'+
        '<div class="training-layout">'+roster+'<div class="grow-detail"><div class="training-partner">'+picker+
        '</div><section class="training-plan">'+this.trainingPlan(advice,partner)+
        '<details class="partner-assessment"><summary>'+image('img/misc/calendar-research.png','','game-icon')+
        '评分与产出<span id="gradeValue"></span></summary><div id="trainingGrade" class="assessment"></div></details></section></div></div></div>';
    },
    partnerInfo(p,fromBox){
      const {catalog}=ctx.read(),s=catalog.pokemon.get(p.speciesId);
      const interval=p.observedFrequency||(p.level&&p.nature?actualFrequency(catalog,p):null);
      const field=(key,value)=>'<div><dt>'+key+'</dt><dd>'+e(value??'—')+'</dd></div>';
      const identity='<div class="info-identity">'+monImage(p,'')+'<div><strong>'+e(p.nickname||s.name)+'</strong>'+
        '<small>'+[p.nickname?s.name:'','Lv.'+(p.level||'—'),{male:'雄性',female:'雌性'}[p.gender],p.shiny?'异色':''].filter(Boolean).map(e).join(' · ')+'</small></div>'+specialtyTag(s)+'</div>';
      const carry=carryCapacity(catalog,p),berry=berryDetails(catalog,p);
      const facts='<dl class="info-facts">'+field('性格',catalog.natures.get(p.nature)?.name)+
        field('共同睡眠',p.sleepHours==null?null:p.sleepHours+' 小时')+field('睡眠缎带',p.ribbon?[0,200,500,1000,2000][p.ribbon]+' 小时':'未佩戴')+
        field('携带上限',carry==null?null:carry+' 个')+field('帮忙间隔',interval?Math.floor(interval/60)+'分'+interval%60+'秒':null)+
        '<div><dt>树果</dt><dd>'+(berry?image(berry.image,berry.name,'')+' ×'+(berry.quantity??'—'):'—')+'</dd></div></dl>';
      const subs=p.subskills.map((id,i)=>{
        const skill=catalog.subskills.get(id);
        return '<div class="info-sub'+(p.level<UNLOCKS[i]?' is-locked':'')+'"><small>Lv.'+UNLOCKS[i]+'</small>'+
          '<span>'+e(skill?.name||'—')+'</span><b>'+e(subskillAmount(skill))+'</b></div>';
      }).join('');
      return modal('partnerInfo','伙伴资料','<div class="partner-info">'+identity+facts+ingredientRoute(catalog,p)+mainSkillCard(catalog,p,true)+subs+'</div>',
        (fromBox?'<button type="button" class="tool-action" data-page="training" data-id="'+e(p.id)+'">培养清单</button>':'')+
        button('edit-profile','编辑','primary','data-id="'+e(p.id)+'"'));
    },
    trainingPlan(advice,partner){
      const {catalog,state}=ctx.read();
      const evolution=advice.routes.length?evolutionDialog(catalog,partner,forecastSettings(state),advice.branch):'';
      return this.trainingAdvice(advice,partner)+evolution;
    },
    trainingAdvice(advice,partner=ctx.read().draft){
      const {catalog}=ctx.read();
      const detail=(text,slot)=>{
        const ingredient=slot&&catalog.ingredients.get(slot.id);
        return '<div class="training-detail"><span>'+e(text)+'</span>'+
          (ingredient?countWithName(ingredient,slot.count):'')+'</div>';
      };
      const note=advice.note?detail(advice.note,advice.slot):'';
      const later=advice.later?detail('Lv.'+advice.later.level+' '+advice.later.detail,advice.later.slot):'';
      const skill=mainSkillDetails(catalog,partner);
      const skillPreview='<span class="training-preview">'+e(skill.name)+(partner.skillLevel?' · Lv.'+partner.skillLevel:'')+'</span>';
      const branch=advice.branch;
      const routes=branch?[...advice.routes].sort((a,b)=>Number(b.species===branch.species)-Number(a.species===branch.species)):advice.routes;
      const forms=routes.slice(0,3).map(route=>monImage(route.profile,'training-form')).join('');
      const remaining=advice.routes.length-3;
      const targets='<span class="training-preview">'+forms+(remaining>0?'+'+remaining:'')+
        (advice.routes.length===1?e(advice.routes[0].species.name):'')+'</span>';
      const evolves=advice.routes.length?opener('evolutionDialog',(advice.routes.length>1?'进化方向':'进化路线')+targets,icon('energy')):'';
      const basis=advice.basis?'<div class="training-detail">Lv.'+advice.basis.level+' '+e(catalog.pokemon.get(advice.basis.speciesId).name)+' '+Number(advice.basis.score.toFixed(1))+' 分 · 留用线 '+advice.threshold+'</div>':'';
      const sameBasis=branch&&advice.basis?.level===branch.level&&branch.tied.some(s=>s.id===advice.basis.speciesId);
      const recommendationLine=branch?'<div class="training-detail branch-pick"><strong>'+
        (branch.tied.length>1?'并列推荐 ':'推荐方向 ')+e(branch.tied.map(s=>s.name).join('、'))+'</strong>'+
        '<span>Lv.'+branch.level+' · '+Number(branch.score.toFixed(1))+' 分'+(sameBasis?' · 留用线 '+advice.threshold:'')+'</span>'+
        help('按同等级分支评分比较，分数相同时优先考虑当前队伍搭配。'+
          (branch.energy==null?'缺少产出资料，暂不比较收益。':'按 Lv.'+branch.energyLevel+' '+(branch.teamSize>1?'搭配 '+(branch.teamSize-1)+' 名队友':'单独上阵')+'估算，合计约 '+Math.round(branch.energy).toLocaleString('zh-CN')+' 能量 / 日。')+
          '不计随机食材、扩锅等间接技能收益。实际进化条件见进化路线。','进化分支推荐依据')+'</div>':'';
      const recommendation=advice.tier==='missing'?'':'<section class="training-card"><dl class="training-heading">'+
        '<div><dt>培养建议</dt><dd>'+trainingBadge(advice.tier)+'</dd></div>'+
        '<div><dt>下一步</dt><dd class="training-action">'+e(advice.action)+'</dd></div></dl>'+
        (sameBasis?'':basis)+recommendationLine+note+(advice.materials?evolutionMaterials(catalog,partner.speciesId,advice.materials):'')+later+'</section>';
      return (advice.growth?growthView.decision(advice.growth):recommendation)+'<div class="training-actions">'+evolves+opener('trainingSkills','技能强化'+skillPreview,image(skill.icon,'','game-icon'))+'</div>'+
        trainingSkills(advice,skill.icon,partner);
    },
    teamLoading() {
      const {state}=ctx.read(),members=state.currentTeam.map(id=>state.profiles.find(p=>p.id===id)).filter(Boolean);
      return '<div class="team-loading" role="status" aria-live="polite" aria-busy="true"><div class="team-loading-art" aria-hidden="true">'+(members.length?members.map(p=>monImage(p,'')).join(''):image('img/misc/team.png','',''))+'</div><strong>正在搭配队伍</strong>'+loadingDots+'</div>';
    },
    teamResults(result,selected=0,detailsOpen=false) {
      const {catalog,state,currentTeamReport,teamType}=ctx.read();
      const name=p=>p.nickname||catalog.pokemon.get(p.speciesId).name;
      const member=id=>state.profiles.find(p=>p.id===id);
      const note=(messages)=>messages?.length?'<p class="team-incomplete">'+e(messages.join('；'))+'</p>':'';
      const teamIcon='img/misc/team.png',viewBox='<button type="button" class="primary" data-page="box">查看盒子</button>';
      if(!state.profiles.length)return emptyState(teamIcon,'盒子暂无伙伴',button('new-profile','添加伙伴','primary'));
      if(!state.profiles.some(p=>p.eligible!==false))return emptyState(teamIcon,'在盒子里勾选「参与组队」',viewBox);
      if(!result)return '';
      let html=note(result.teams.length&&result.missingSlots?['可推荐 '+(5-result.missingSlots)+' 只伙伴']:[]);
      if(result.blockedTarget){
        const {name,required,capacity,competing}=result.blockedTarget;
        html+=note([competing?'「'+name+'」的主料会优先做成「'+competing+'」。':'「'+name+'」需要 '+required+' 个锅位，平日容量为 '+capacity+'。']);
      }
      if(result.invalid?.length)html+='<div class="team-excluded"><span>'+result.invalid.length+' 只资料不全</span>'+help(result.invalid.map(x=>x.name+'：'+x.missing.join('、')).join('；'),'未参与推荐的原因')+'</div>';
      if(!result.teams.length)return html+emptyState(teamIcon,'暂无可用伙伴',viewBox);
      const choices=result.teams.map((team,index)=>{
        const added=team.ids.filter(id=>!state.currentTeam.includes(id)),removed=state.currentTeam.filter(id=>!team.ids.includes(id));
        const isCurrent=!added.length&&!removed.length;
        const delta=currentTeamReport?.available?Math.round(team.score-currentTeamReport.score):null;
        const change=isCurrent?'当前':!removed.length?'补 '+added.length+' 只':!added.length?'减 '+removed.length+' 只':
          added.length===removed.length?added.length+' 只':'上 '+added.length+' 下 '+removed.length;
        const difference=delta===null?'—':(delta>0?'+':delta<0?'−':'')+ctx.fmt(Math.abs(delta));
        const row='<button type="button" class="team-choice" data-team-choice="'+index+'" aria-pressed="'+(index===selected)+'" aria-controls="chosenTeam">'+
          '<span>'+(index===0?'推荐':'备选 '+index)+'</span><span>'+change+'</span><strong>'+ctx.fmt(team.score)+'</strong>'+
          '<span class="team-diff'+(delta<0?' negative':'')+'">'+difference+'</span></button>';
        return {team,added,removed,isCurrent,row};
      });
      const {team,added,removed,isCurrent}=choices[selected];
      const baseline=currentTeamReport?.available?'<span>当前 <b>'+ctx.fmt(currentTeamReport.score)+'</b> / 日</span>':'';
      const comparison='<div class="team-comparison" role="group" aria-label="对比推荐队伍">'+
        '<div class="team-columns"><span>方案</span><span>换人</span><span>总能量 / 日</span><span>比当前</span></div>'+
        choices.map(x=>x.row).join('')+'</div>';
      const swap=(ids,incoming)=>ids.length?'<div class="team-swap-side"><small data-swap="'+(incoming?'in':'out')+'">'+
        '<svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M8 2 15 14H1Z"/></svg>'+
        (incoming?'换上':'换下')+'</small><div>'+
        ids.map(id=>member(id)).filter(Boolean).map(p=>'<span>'+e(name(p))+'</span>').join('、')+'</div></div>':'';
      const roster=team.members.map((m,index)=>{
        const joining=added.includes(m.profile.id);
        const role=!index?'队长':joining?'换上':'保留';
        return '<div class="member'+(!index?' captain':joining?' incoming':'')+'">'+
          memberContent(m.profile,role,name(m.profile))+'</div>';
      }).join('');
      const recipes=new Map();for(const meal of team.cooking.meals){const item=recipes.get(meal.id)||{...meal,count:0};item.count+=meal.servings??1;recipes.set(meal.id,item);}
      const meals=[...recipes.values()].map(meal=>{
        const recipe=catalog.recipes.get(meal.id)||mixedRecipe(teamType);
        const count=meal.count<.01?'<0.01':ctx.fmt(Math.floor(meal.count*100+1e-7)/100,2);
        return '<span class="team-meal">'+image(recipe.image||'img/mainskill/pot.png','','')+
          '<span>'+e(meal.name)+'</span><b>×'+e(count)+'</b></span>';
      }).join('');
      const metric=(src,label,value)=>'<div>'+image(src,'','')+'<span><small>'+label+'</small><b>'+ctx.fmt(value)+'</b></span></div>';
      const supply=Object.entries(team.ingredients).filter(([,n])=>n>0).map(([id,n])=>{const ing=catalog.ingredients.get(id);return ingredientCount(ing,ctx.fmt(n,1));}).join('');
      return html+'<article class="team-result"><div class="result-heading"><h2>推荐队伍</h2>'+baseline+'</div>'+comparison+
        '<div id="chosenTeam" aria-live="polite"><div class="team-members">'+roster+'</div>'+
        (!isCurrent?'<div class="team-swaps" aria-label="更换方案">'+swap(removed,false)+swap(added,true)+'</div>':'')+
        '<details class="team-breakdown"'+(detailsOpen?' open':'')+'><summary>每日能量与料理</summary>'+
        '<h3 class="team-section-title">每日能量</h3><div class="team-energy">'+metric('img/mainskill/berries.png','树果',team.berryEnergy)+metric('img/mainskill/strength.png','技能',team.skillEnergy)+metric('img/mainskill/pot.png','料理',team.cookingEnergy)+'</div>'+
        (meals?'<h3 class="team-section-title">日均料理 '+help('按平日锅容量估算，食材可跨天积攒。','日均料理说明')+'</h3><div class="team-meals">'+meals+'</div>':'')+
        '<div class="team-supply-heading"><h3 class="team-section-title">食材收益 / 日</h3>'+help('只算普通帮忙，不含技能食材和食材券。','食材收益说明')+'</div><div class="team-result-supply">'+supply+'</div>'+
        '</details><div class="team-result-actions">'+button('use-recommended',isCurrent?'已是当前队伍':'设为当前队伍',isCurrent?'':'primary','data-index="'+selected+'"'+(isCurrent?' disabled':''))+'</div></div></article>';
    },
    profileActions(judged=false,editing=false,fromTraining=false) {
      return '<div class="game-topline"><div class="profile-heading">'+
        '<button type="button" class="quiet icon-button" data-action="return-box" aria-label="返回'+(fromTraining?'培养清单':'盒子')+'">'+chevronRightIcon+'</button>'+
        '<h2 class="profile-title">'+(editing?'编辑资料':judged?'评分与培养':'伙伴资料')+'</h2></div><div class="game-top-actions">'+
        (judged?button('revise-profile','编辑资料','tool-action'):'')+'</div></div>';
    },
    profile(judged=false) {
      const {catalog,state,draft:p}=ctx.read(),s=catalog.pokemon.get(p.speciesId);
      const carry=carryCapacity(catalog,p),interval=p.observedFrequency||(p.level&&p.nature?actualFrequency(catalog,p):null);
      const traits='<div class="partner-traits"><div class="nature-picker">'+
        select('nature','性格',[{id:'',name:'未选择'},...catalog.natures.values()],p.nature||'')+
        toolDialog('profileDetails','更多资料')+'</div></div>';
      const ribbon='<div class="ribbon-picker">'+select('ribbon','睡眠缎带',[{id:0,name:'未佩戴'},{id:1,name:'200 小时'},{id:2,name:'500 小时'},{id:3,name:'1000 小时'},{id:4,name:'2000 小时'}],p.ribbon)+'</div>';
      const helping='<div class="partner-helping">'+
        '<div class="frequency-summary"><span>携带上限 '+help('已计进化、副技能和缎带。与游戏不符时，可在「更多资料」修改。')+'</span><strong>'+(carry==null?'—':ctx.fmt(carry)+' 个')+'</strong></div>'+
        '<div class="frequency-summary"><span>帮忙间隔</span><strong>'+(interval?ctx.fmt(Math.floor(interval/60))+'分'+interval%60+'秒':'—')+'</strong></div>'+
        berrySummary(catalog,p)+'</div>';
      const details='<div class="field-grid profile-details">'+input('nickname','昵称（可不填）',p.nickname)+'<div class="gender-picker">'+select('gender','性别',[{id:'',name:'未记录',symbol:'—'},{id:'male',name:'雄性',symbol:'♂'},{id:'female',name:'雌性',symbol:'♀'}],p.gender||'')+'</div>'+number('carry','面板携带上限',p.carry,1,200)+number('observedFrequency','面板间隔 / 秒',p.observedFrequency,1,30000,'','与估算一致可留空。好露营券、EX 和队友加速另算。')+number('sleepHours','共同睡眠 / 小时',p.sleepHours,0,100000,'step="0.1"','留空时按缎带判断能否进化。')+'<div class="field appearance-field"><span class="field-caption">外观</span>'+checkbox('shiny','异色',p.shiny)+'</div></div>';
      const ingredientSlots='<div class="section-caption"><h3>食材槽</h3></div><div class="ingredient-slot-grid">'+INGREDIENT_UNLOCKS.map((n,i)=>'<div class="ingredient-slot '+(p.level&&p.level<n?'slot-locked':'')+'">'+select('ing'+i,'Lv.'+n,[{id:'',name:'未选择'},...s.ingredientOptions[i].map(x=>({id:x.id,name:catalog.ingredients.get(x.id).name,quantity:x.count}))],p.ingredients[i]||'',{locked:Boolean(p.level&&p.level<n)})+'</div>').join('')+'</div>';
      const speciesField=select('species','选择宝可梦',[...catalog.pokemon.values()],p.speciesId,{hidden:judged});
      const identity='<div class="partner-identity">'+(judged?speciesField:'<div class="partner-picker">'+speciesField+'</div>')+
        '<div class="quick-levels">'+number('level','宝可梦等级',p.level,1,100)+ribbon+'</div>'+
        traits+helping+'</div>';
      const abilities='<div class="partner-abilities">'+ingredientSlots+mainSkillCard(catalog,p)+
        '<div class="section-caption"><h3>副技能</h3></div>'+skills(catalog,p)+'</div>';
      const actions='<div class="actions main-actions">'+button('save-profile',p.id?'保存修改':'保存到盒子',p.id||judged?'primary':'')+
        (p.id?'':button('judge',judged?'查看评分':'选宠鉴定',judged?'tool-action':'primary'))+'</div>';
      return '<section class="game-panel partner-sheet">'+identity+abilities+actions+
        modal('profileDetails','更多资料',details,'<button type="button" class="primary" data-dialog-close>完成</button>','data-profile-dialog')+
        '</section>';
    },
    food(result,timing,now) {
      const {catalog,state,foodDraft}=ctx.read(),type=state.dishType,all=[...catalog.ingredients.values()],stock=all.filter(x=>(state.inventory[x.id]||0)>0),total=Object.values(state.inventory).reduce((a,x)=>a+x,0);
      const chips=stock.map(x=>ingredientCount(x,state.inventory[x.id])).join('');
      const bag=modal('inventoryDialog','食材背包','<label class="dialog-search-label"><input type="search" data-filter="bagInventory" placeholder="搜索食材" aria-label="搜索背包食材"></label><div id="bagInventory" class="bag-grid">'+all.map(x=>foodTile(x,'data-inventory',state.inventory[x.id]||0)).join('')+filterEmpty()+'</div>',button('save-inventory','保存库存','primary'));
      const reserve=modal('reserveDialog','自选预留','<div class="section-caption"><h3>按菜谱预留</h3>'+help('选「使用预留」并确认做饭后扣一份。按食材保留的数量不变。','预留说明')+'</div><div id="reservePlanGrid" class="reserve-plan-grid" aria-live="polite"></div><details class="plain"><summary>按食材保留</summary><div class="bag-grid reserve-bag">'+all.map(x=>foodTile(x,'data-minimum',state.minimum[x.id]||0)).join('')+'</div></details>',button('clear-reserves','清除预留','quiet')+button('save-minimum','保存预留','primary'));
      const planEditor=modal('reservePlanDialog','添加菜谱预留','<div class="reserve-editor">'+select('reserveRecipe','菜谱',[...catalog.recipes.values()].sort((a,b)=>(a.order||0)-(b.order||0)),catalog.data.recipes[0].id)+number('reserveServings','份数',1,1,21)+'</div>','<button type="button" data-dialog-close>取消</button>'+button('add-plan','确认添加','primary'));
      const mealOptions='<div class="meal-options">'+checkbox('avoidRecipe','避免加料后变成其他料理',foodDraft.avoidOtherRecipes)+'</div>';
      const conditions=modal('foodConditions','本餐条件',mealStrategyFields(state)+ctx.capacityForm(mealOptions,timing.at),button('save-food-conditions','保存条件','primary'));
      const reserveCount=state.plans.length+Object.values(state.minimum).filter(n=>n>0).length;
      const levelRecipes=[...catalog.recipes.values()].sort((a,b)=>Number(b.type===type)-Number(a.type===type)||(a.order||0)-(b.order||0));
      const levels=modal('recipeLevelsDialog','菜谱等级','<div class="recipe-levels-toolbar"><label class="dialog-search-label"><input type="search" data-filter="recipeLevelsGrid" placeholder="搜索菜谱" aria-label="搜索菜谱等级"></label><button type="button" class="tool-action" data-import="recipes">导入菜谱截图</button></div><div id="recipeLevelsGrid" class="recipe-levels-grid">'+levelRecipes.map(recipe=>'<article class="recipe-level-tile" data-filter-text="'+e(recipe.name+' '+(recipe.aliases||[]).join(' '))+'">'+image(recipe.image,'','')+'<strong>'+e(recipe.name)+'</strong><label class="recipe-level-input"><span>等级</span><input id="recipe-level-'+recipe.id+'" data-recipe-level="'+recipe.id+'" type="number" inputmode="numeric" min="1" max="70" value="'+(state.settings.recipeLevels[recipe.id]||1)+'" aria-label="'+e(recipe.name)+'等级"></label></article>').join('')+filterEmpty()+'</div>',button('save-recipe-levels','保存等级','primary'));
      const forecast=foodTiming(timing,now);
      const slotButton=(slot,label,done=false)=>button('prepare-'+slot+'-meal',label,'',
        'aria-pressed="'+(slot===forecast.slot)+'"'+(done?' disabled title="这餐已确认"':''));
      const prepare='<div class="field cooking-slot"><span class="field-caption" id="cookingTimeDate" aria-live="polite">'+e(forecast.date)+'</span>'+
        '<div class="meal-timing" role="group" aria-label="选择餐次">'+slotButton('previous','上一餐',timing.previousMealDone)+
        slotButton('current','本餐',timing.currentMealDone)+slotButton('next','下一餐')+'</div></div>';
      const clock='<div class="field cooking-time"><span class="field-caption"><label for="cookingTime">料理时间</label>'+
        help(forecast.help,'食材预测说明')+button('cook-now','此刻','cook-now',timing.currentMealDone?'disabled title="这餐已确认"':'')+'</span>'+
        '<input id="cookingTime" type="time" step="60" aria-describedby="cookingTimeDate" value="'+e(forecast.clock)+'"></div>';
      const preparation='<div class="forecast-preparation">'+clock+prepare+'</div><div id="mealTimeHint" aria-live="polite" hidden></div>'+
        button('plan-meal','规划'+forecast.mealLabel,'primary meal-plan-action','id="planMeal"');
      const inventory='<details id="supplyDetails"><summary>背包与食材收益</summary>'+
        '<div class="section-caption"><h3>背包 · '+total+'</h3><button type="button" class="tool-action" data-dialog="inventoryDialog">手动修改</button></div>'+
        (chips?'<div class="stock-preview">'+chips+'</div>':'')+forecast.supply+'</details>';
      const options='<details id="planOptions"><summary>更多设置</summary>'+
        opener('reserveDialog','自选预留<span id="reserveCount">'+(reserveCount||'')+'</span>')+
        opener('recipeLevelsDialog','菜谱等级')+opener('weekDialog','本周设置')+'</details>';
      const cooking='<section class="game-panel cooking-sheet"><input type="hidden" id="dishType" value="'+type+'">'+
        '<div class="meal-choice-heading"><span>'+e(DISH_TYPES[type])+'</span>'+
        '<button type="button" class="tool-action" data-dialog="foodConditions">规划条件 · <span id="capacityTotal">'+forecast.capacity+'</span> 锅位</button></div>'+
        foodMealRecipe(forecast.mealLabel)+'<div id="readyReservations" aria-live="polite">'+readyReservations()+'</div>'+preparation+inventory+options+'</section>';
      return '<div class="split game-split meal-layout"><section class="game-panel result-panel" id="mealResult" tabindex="-1">'+result+'</section>'+
        cooking+'</div>'+
        bag+reserve+planEditor+conditions+levels+recipeSupplyDialog({...ctx,modal},now);
    },
    team(result) {
      const {catalog,state,locked,teamTarget,teamType,currentTeamReport,teamActivity,hasTeamResult}=ctx.read();
      const name=p=>p.nickname||catalog.pokemon.get(p.speciesId).name;
      const options=state.profiles.map(p=>({id:p.id,name:name(p)}));
      const slots=Array.from({length:5},(_,i)=>{
        const id='member'+i,role=i?'位置 '+(i+1):'队长',label=i?'队员 '+(i+1):'队长';
        const p=state.profiles.find(item=>item.id===state.currentTeam[i]),title=p?name(p):'';
        const choices=[{id:'',name:i?'选择队员':'选择队长'},...options];
        return select(id,label,choices,p?.id||'',{hidden:true})+
          '<button type="button" class="member'+(i?'':' captain')+'" data-picker="'+id+'" aria-haspopup="dialog" '+
          'aria-label="'+e(p?label+'，'+title+'，Lv.'+(p.level||'?'):'选择'+label)+'">'+memberContent(p,role,title)+'</button>';
      }).join('');
      const lockBody=state.profiles.filter(p=>p.eligible).map(p=>'<label class="collect-tile lock-tile"><input type="checkbox" data-locked="'+e(p.id)+'"'+(locked.has(p.id)?' checked':'')+'>'+monImage(p,'')+'<strong>'+e(p.nickname||catalog.pokemon.get(p.speciesId).name)+'</strong><small>Lv.'+(p.level||'?')+'</small></label>').join('');
      const locks=modal('teamLocks','锁定伙伴',lockBody?'<div class="collect-grid">'+lockBody+'</div>':emptyState('img/misc/team.png',state.profiles.length?'暂无参与组队的伙伴':'盒子暂无伙伴'),'<button type="button" class="primary" data-dialog-close>完成</button>');
      const targetField=select('targetRecipe','目标料理',[{id:'',name:'未指定'},...recipeChoices(teamType,false)],teamTarget,{hidden:true});
      const info=teamActivity?.labels.length?describeTeamEffects(teamActivity.effects,catalog):'';
      const activity=teamActivity?.labels.length?'<span class="team-context-chip team-activity">'+
        image(calendarIcon({title:teamActivity.labels[0]}),'','')+
        e(teamActivity.labels.join(' · '))+(info?help(info,'活动加成'):'')+'</span>':'';
      const {goPlusEnabled,goPlusLevel}=state.settings;
      const plusArt=image('img/pokemon/pikachu_nightcap.png','','nightcap');
      const goPlus=modal('teamPlus','GO Plus+',
        '<div class="plus-companion">'+plusArt+'<div><strong>睡帽皮卡丘</strong>'+
        help('不占队位。按友好度估算树果和食材，不含补给站奖励。','GO Plus+ 计算说明')+'</div>'+
        checkbox('goPlusEnabled','计入队伍收益',goPlusEnabled)+'</div>'+
        '<fieldset class="go-plus-level" id="plusFriendship"'+(goPlusEnabled?'':' disabled')+'>'+
        '<label for="goPlusLevel">友好度</label>'+ctx.countInput('goPlusLevel','GO Plus+ 友好度',goPlusLevel,1,20)+'</fieldset>',
        button('apply-team-plus','完成','primary'));
      const sources=[currentTeamReport?.members?.length?'当前队伍':'',currentTeamReport?.goPlus?'睡帽皮卡丘':''].filter(Boolean);
      const calculation=currentTeamReport?.missing?.length?currentTeamReport.missing.join('；')+'。':
        (sources.length?'按'+sources.join('和')+'的日均产出估算。':'');
      const basis=help(calculation+'合计树果、技能和料理能量。指定料理后，优先比较每日可做份数。锁定的伙伴必定入队。','每日能量与推荐依据');
      const energy='<span class="current-team-energy"><strong>'+(currentTeamReport?.available?ctx.fmt(currentTeamReport.score):'—')+
        '</strong><small>总能量 / 日</small>'+basis+'</span>';
      const dishName=e(teamType==='all'?'所有料理':DISH_TYPES[teamType]);
      const target=catalog.recipes.get(teamTarget);
      const dishArt=target?.image||(DISH_TYPES[teamType]?mixedRecipe(teamType).image:'img/mainskill/pot.png');
      const dish='<div class="team-dish">'+image(dishArt,'','')+
        '<strong>'+dishName+'</strong></div>';
      const header='<div class="game-topline team-title"><div class="current-team-heading"><h2>本周队伍</h2>'+energy+
        '</div>'+(activity?'<div class="game-top-actions team-context">'+activity+'</div>':'')+'</div>';
      const goalName=target?e(target.name):'未指定';
      const goal='<div class="team-meal-goal">'+targetField+dish+
        '<div class="team-goal"><small>目标料理</small><span class="team-goal-name">'+goalName+'</span></div>'+
        '<button type="button" class="icon-button edit-goal" data-picker="targetRecipe" aria-haspopup="dialog" aria-label="修改目标料理，'+goalName+'">'+
        '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 5 4 4M4 20l4-1L21 6l-4-4L4 15z"/></svg></button></div>';
      const plusLabel=goPlusEnabled?'友好度 '+goPlusLevel:'未启用';
      const plus='<button type="button" class="member team-plus-entry" data-dialog="teamPlus" aria-haspopup="dialog"'+
        ' aria-label="GO Plus+，睡帽皮卡丘，'+plusLabel+'"><span class="member-role">GO Plus+</span>'+plusArt+
        '<span class="member-name">皮卡丘</span><small'+(goPlusEnabled?' class="plus-level"':'')+'>'+plusLabel+'</small></button>';
      const lockAction=state.profiles.length?toolDialog('teamLocks','锁定伙伴'+(locked.size?' · '+locked.size:'')):'';
      const rerun=state.profiles.some(p=>p.eligible!==false)?'<div class="actions main-actions" id="rerunTeam">'+
        button('recommend',hasTeamResult?'重新推荐':'推荐队伍','primary')+'</div>':'';
      return header+'<section class="game-panel team-setup"><input type="hidden" id="teamType" value="'+teamType+'">'+
        '<div class="team-lineup"><div class="team-members current-team-slots">'+slots+plus+'</div></div>'+
        '<div class="team-options">'+goal+
        (lockAction||rerun?'<div class="team-commands">'+lockAction+rerun+'</div>':'')+
        '</div></section><section id="teamResults" class="game-team-results">'+result+'</section>'+locks+goPlus;
    },
    box() {
      const {catalog,state,boxFilters,boxSearch,boxSort='team'}=ctx.read();
      const {specialties,berries,ingredients,shiny,minScore,growth=[]}=boxFilters;
      const positions=new Map(state.currentTeam.map((id,index)=>[id,index]));
      const rank=id=>positions.get(id)??positions.size;
      const scores=new Map();
      const scoreOf=p=>{
        if(!scores.has(p.id))scores.set(p.id,lineGrade(catalog,p,30,state.settings.threshold));
        return scores.get(p.id);
      };
      const byGrowth=(a,b)=>ctx.planFor?compareGrowth(ctx.planFor(a),ctx.planFor(b)):0;
      const sorts={
        team:['上阵优先',(a,b)=>rank(a.id)-rank(b.id)||byGrowth(a,b)],
        growth:['培养优先',byGrowth],
        score:['评分从高到低',(a,b)=>(scoreOf(b).score??-1)-(scoreOf(a).score??-1)],
        level:['等级从高到低',(a,b)=>(b.level||0)-(a.level||0)],
        dex:['图鉴编号',(a,b)=>catalog.pokemon.get(a.speciesId).dex-catalog.pokemon.get(b.speciesId).dex],
        newest:['最近录入'],oldest:['最早录入']
      };
      const profiles=state.profiles.filter(profile=>{
        const species=catalog.pokemon.get(profile.speciesId);
        return (!growth.length||growth.includes(ctx.planFor(profile).kind))&&(!shiny||profile.shiny)&&(!specialties.length||specialties.includes(species.specialty))&&
          (!berries.length||berries.includes(species.berry))&&(!ingredients.length||profile.ingredients.some(id=>ingredients.includes(id)));
      });
      if(boxSort==='newest')profiles.reverse();
      else if(sorts[boxSort]?.[1])profiles.sort(sorts[boxSort][1]);
      const cards=profiles.map(p=>{
        const s=catalog.pokemon.get(p.speciesId),g=scoreOf(p);
        const score=g.available&&g.score!==null?ctx.fmt(g.score,1):null;
        if(minScore!==null&&(score===null||Number(score)<minScore))return '';
        const gradeLabel=g.available&&g.score===null?'':'<span class="card-grade" title="Lv.30 · '+e(catalog.pokemon.get(g.speciesId).name)+' · 进化路线最高分">'+(score??(s.available?'待补':'参数待补'))+'</span>';
        const label=e((p.nickname||s.name)+' Lv.'+(p.level||'?'));
        const manage=button('manage-profile','管理','quiet partner-menu','data-id="'+e(p.id)+'" aria-haspopup="dialog" aria-label="管理'+label+'"');
        return '<article class="partner-card" aria-label="'+label+'" data-filter-text="'+e(searchTerms(p.nickname,s.name,s.key,s.dex,...s.aliases))+'">'+
          '<div class="partner-card-badges">'+(positions.has(p.id)?'<span class="on-team">上阵中</span>':specialtyTag(s))+gradeLabel+'</div>'+
          '<button type="button" class="partner-card-main" data-action="view-profile" data-id="'+e(p.id)+'" aria-label="查看'+label+'的资料" aria-haspopup="dialog">'+monImage(p,'')+
          '<span class="partner-name"><strong>'+e(p.nickname||s.name)+'</strong><small>Lv.'+(p.level||'?')+'</small></span>'+
          (p.nickname?'<small>'+e(s.name)+'</small>':'')+'<span class="partner-facts">'+(positions.has(p.id)?specialtyTag(s):'')+berryLabel(catalog,p)+'</span>'+
          keepLabel(ctx.planFor?.(p))+ingredientRoute(catalog,p)+'</button><div class="partner-card-actions"><label class="checkbox"><input type="checkbox" data-eligible="'+e(p.id)+'" aria-label="'+label+'参与组队"'+(p.eligible?' checked':'')+'>参与组队</label>'+manage+'</div></article>';
      }).join('');
      const filterCount=growth.length+specialties.length+berries.length+ingredients.length+Number(shiny)+Number(minScore!==null);
      const sort='<label class="box-sort tool-action" title="'+sorts[boxSort][0]+'">'+
        '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 7l4-4 4 4M7 3v18m6-4 4 4 4-4M17 21V3"/></svg>'+
        '<span>'+sorts[boxSort][0]+'</span><select id="boxSort" aria-label="盒子排序">'+
        Object.entries(sorts).map(([key,[label]])=>'<option value="'+key+'"'+(key===boxSort?' selected':'')+'>'+label+'</option>').join('')+'</select></label>';
      const toolbar='<div class="box-toolbar"><div class="box-search-actions"'+(state.profiles.length?'':' hidden')+'>'+
        '<input id="boxSearch" type="search" data-filter="pokemonBox" value="'+e(boxSearch)+'" placeholder="名字 / 昵称 / 拼音" aria-label="搜索盒子伙伴、昵称或拼音">'+sort+
        '<button type="button" class="tool-action box-filter-trigger" data-dialog="boxFilterDialog" aria-haspopup="dialog"'+(filterCount?' data-active':'')+'>筛选'+(filterCount?' · '+filterCount:'')+'</button></div>'+
        toolDialog('boxSettings','留用线 '+state.settings.threshold)+'</div>';
      const grid=state.profiles.length?cards+filterEmpty(Boolean(cards)):emptyState('img/misc/box.png','盒子暂无伙伴');
      const menu=modal('partnerMenu','伙伴管理','<div id="managedPartner" class="managed-partner"></div>',
        '<button type="button" data-dialog-close>取消</button>'+button('remove-profile','从盒子移出','danger','id="removePartner"'));
      return '<div class="game-topline"><h2>我的伙伴 <span class="count-bubble">'+state.profiles.length+'</span></h2>'+
        '<div class="game-top-actions"><button type="button" class="tool-action" data-page="box/import">导入截图</button>'+
        button('new-profile','添加伙伴','primary')+'</div></div>'+
        menu+toolbar+'<div id="pokemonBox" class="partner-card-grid">'+grid+'</div>'+boxFilterDialog(catalog,boxFilters)+
        modal('boxSettings','留用线',number('threshold','个人留用线',state.settings.threshold,0,100),button('save-threshold','保存留用线','primary'));
    }
  };
}
