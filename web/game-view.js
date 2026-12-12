import { UNLOCKS,INGREDIENT_UNLOCKS } from './core/catalog.js';
import {chevronRightIcon,loadingDots} from './icons.js';
import { grade,actualFrequency,carryCapacity } from './core/math.js';
import {calendarIcon} from './core/calendar.js';
import {describeTeamEffects} from './core/team-event-rules.js';
import { potCapacity,DISH_TYPES,mixedRecipe } from './core/food.js';
import { mainSkillDetails,berryDetails,SPECIALTY_LABELS,SPECIALTY_ICONS } from './core/pokemon-details.js';
import { specialtyBadge,ingredientCount,emptyState } from './picker.js';
import {recipeSupplyDialog} from './recipe-supply-view.js';
import {evolutionTargets} from './core/evolution.js';
import {EVOLUTION_ITEM_NAMES} from './core/evolution-advice.js';
import {EVOLUTION_CANDY_ART,EVOLUTION_ITEM_ART} from './core/evolution-material-data.js';
import {createEvolutionView} from './evolution-view.js';
import {TRAINING_LABELS,TRAINING_LEVEL_CAP} from './core/training-advice.js';
import {currentForecast,forecastSettings} from './core/week.js';
import {MEAL_STRATEGIES} from './core/meal-strategy.js';
import {inventoryTime,preparationState} from './core/preparation.js';

const clockFormat=new Intl.DateTimeFormat('zh-CN',{hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const dateFormat=new Intl.DateTimeFormat('zh-CN',{month:'numeric',day:'numeric'});
const filterEmpty=(forSearch=true)=>'<div class="filter-empty"'+(forSearch?' data-filter-empty hidden':'')+'>'+emptyState('img/mainskill/helps.png','无匹配结果')+'</div>';
export function subskillTone(id){
  if(!id)return '';
  if(id.includes('Bonus')||id==='Berry Finding S'||id==='Skill Level Up M')return 'gold';
  return id==='Skill Level Up S'||id.endsWith('M')||id.endsWith('L')?'blue':'';
}
export function createGameViews(ctx) {
  const {e,image,monImage,select,number,input,checkbox,button,recipeChoices,help}=ctx;
  const icon=(name,cls='game-icon')=>image('img/mainskill/'+name+'.png','',cls);
  const countWithName=(item,count)=>help(item.name,item.name+' ×'+count,ingredientCount(item,count,{showTitle:false}));
  const modal=(id,title,body,footer='',extra='')=>'<dialog id="'+id+'" class="game-dialog" aria-labelledby="'+id+'Title" '+extra+'><header class="dialog-heading"><h2 id="'+id+'Title">'+title+'</h2><button type="button" class="dialog-close" data-dialog-close aria-label="关闭'+title+'">×</button></header><div class="dialog-body">'+body+'</div><div class="dialog-actions">'+footer+'</div></dialog>';
  const opener=(id,title,inside='',cls='')=>'<button type="button" class="game-entry '+cls+'" data-dialog="'+id+'" aria-haspopup="dialog">'+inside+'<span>'+title+'</span><span class="entry-arrow" aria-hidden="true">'+chevronRightIcon+'</span></button>';
  const foodTile=(x,attribute,value)=>{const label=x.name+(attribute==='data-minimum'?'最低保留':'库存'),id='bag-'+attribute+'-'+x.id;return '<label class="bag-slot" for="'+id+'" data-filter-text="'+e(x.name+' '+x.aliases.join(' '))+'">'+image(x.image,'','')+'<span>'+e(x.name)+'</span><span class="bag-count">'+ctx.countInput(id,label,value,0,9999,attribute+'="'+x.id+'" inputmode="numeric"')+'</span></label>';};
  const specialtyTag=s=>specialtyBadge({kind:s.specialty,label:SPECIALTY_LABELS[s.specialty]||'复合',icon:SPECIALTY_ICONS[s.specialty]});
  const berryLabel=(catalog,p)=>{const berry=berryDetails(catalog,p);return berry?'<span class="partner-card-berry">'+image(berry.image,'','')+'<span>'+e(berry.name)+'</span><b>×'+(berry.quantity??'—')+'</b></span>':'';};
  function boxFilterDialog(catalog,filters){
    const group=(title,name,items,selected)=>'<fieldset class="box-filter-group"><legend>'+title+'</legend><div class="box-filter-grid">'+
      [...items].map(({id,name:label,image:art})=>'<label class="box-filter-option"><input type="checkbox" name="'+name+'" value="'+e(id)+'"'+(selected.includes(id)?' checked':'')+'><span>'+image(art,'','')+'<span>'+e(label)+'</span></span></label>').join('')+'</div></fieldset>';
    const specialties=Object.entries(SPECIALTY_LABELS).map(([id,name])=>({id,name,image:SPECIALTY_ICONS[id]}));
    const body='<form id="boxFilterForm" class="box-filter-form"><div class="box-filter-basics">'+
      input('boxMinScore','评分 ≥',filters.minScore,'type="number" name="minScore" min="0" max="100" step="0.1" inputmode="decimal" placeholder="不限"')+
      '<label class="checkbox"><input type="checkbox" name="shiny"'+(filters.shiny?' checked':'')+'>只看异色</label></div>'+
      group('擅长','specialty',specialties,filters.specialties)+group('树果','berry',catalog.berries.values(),filters.berries)+
      group('食材槽','ingredient',catalog.ingredients.values(),filters.ingredients)+'</form>';
    return modal('boxFilterDialog','筛选伙伴',body,button('clear-box-filters','清除筛选','quiet')+
      '<button type="submit" form="boxFilterForm" class="primary">应用筛选</button>');
  }
  function berryCard(catalog,p){
    const berry=berryDetails(catalog,p);if(!berry)return '';
    const explanation='普通帮忙找到树果时的数量，计入当前已解锁的树果数量S；主技能带来的额外树果另算。'+berry.note;
    return '<section class="berry-card" aria-label="树果"><span class="berry-figure">'+image(berry.image,'','')+'</span><div class="berry-card-copy"><span class="berry-caption">树果'+help(explanation,'树果数量说明')+'</span><strong>'+e(berry.name)+'</strong></div><span class="berry-quantity" aria-label="每次树果帮忙数量'+(berry.quantity??'待确认')+'">×'+(berry.quantity??'—')+'</span></section>';
  }
  function mainSkillCard(catalog,p){
    const skill=mainSkillDetails(catalog,p);
    return '<div class="main-skill-card">'+image(skill.icon,'','game-icon')+'<div class="main-skill-copy"><div class="main-skill-topline"><div class="main-skill-heading"><span class="main-skill-label">主技能'+(skill.detail?help(skill.detail,skill.name+'详情'):'')+'</span><strong>'+e(skill.name)+'</strong></div><div class="main-skill-control"><span>Lv.</span>'+ctx.countInput('skillLevel','主技能等级',p.skillLevel,1,8)+'</div></div><p class="main-skill-effect">'+e(skill.description)+'</p>'+(skill.valueText?'<span class="main-skill-amount">'+e(skill.valueText)+'</span>':'')+(skill.levelNote?'<span class="main-skill-level-note">'+e(skill.levelNote)+'</span>':'')+'</div></div>';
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
  function trainingSkills(advice,skillIcon){
    const {main,sub,complete}=advice.upgrades;
    const mainLevels=main.level==null?'填写等级':main.max==null?'核对上限':main.level>=main.max?'Lv.'+main.level+' · 已满级':
      '<span aria-label="从 '+main.level+' 级升至 '+main.max+' 级">Lv.'+main.level+chevronRightIcon+'Lv.'+main.max+'</span>';
    const row=({level,from,to})=>{
      const skillName=from.slice(0,-1),sameSkill=skillName===to.slice(0,-1)&&/[SML]$/.test(from)&&/[SML]$/.test(to);
      return '<li><span>Lv.'+level+'</span><strong>'+(sameSkill?e(skillName)+' '+e(from.at(-1))+chevronRightIcon+e(to.at(-1)):e(from)+chevronRightIcon+e(to))+'</strong></li>';
    };
    const unlocked=sub.filter(item=>item.unlocked),later=sub.filter(item=>!item.unlocked&&item.level<=TRAINING_LEVEL_CAP);
    const empty=complete?'当前无可强化项':ctx.read().draft.level?'核对已解锁副技能':'填写宝可梦等级';
    const now=unlocked.length?'<ul class="training-upgrades">'+unlocked.map(row).join('')+'</ul>':'<p class="metadata">'+empty+'</p>';
    const hint=!complete&&unlocked.length?'核对已解锁副技能':unlocked.length>1?'随机强化一项':'';
    const body='<section class="training-skill-panel"><div class="training-skill-line"><h3>'+image(skillIcon,'','game-icon')+'主技能</h3><strong>'+mainLevels+'</strong></div>'+
      (advice.seedAdvice?'<p class="metadata">'+e(advice.seedAdvice)+'</p>':'')+'</section><section class="training-skill-panel"><h3>副技能</h3>'+now+
      (hint?'<p class="metadata">'+e(hint)+'</p>':'')+(later.length?'<details class="plain"><summary>查看未解锁项</summary><ul class="training-upgrades">'+later.map(row).join('')+'</ul></details>':'')+'</section>';
    return modal('trainingSkills','技能强化',body,'<button type="button" class="primary" data-dialog-close>完成</button>');
  }
  const skills=(catalog,p)=>'<div class="skill-ribbon">'+p.subskills.map((id,i)=>select('sub'+i,'Lv.'+UNLOCKS[i]+' 副技能',[...catalog.subskills.values()],id||'',{hidden:true})+'<button type="button" class="skill-tag '+subskillTone(id)+' '+(p.level&&p.level<UNLOCKS[i]?'is-locked':'')+'" data-picker="sub'+i+'" aria-label="编辑 Lv.'+UNLOCKS[i]+' 副技能" aria-haspopup="dialog"><small>Lv.'+UNLOCKS[i]+'</small>'+e(id?catalog.subskills.get(id).name:'未选择')+'</button>').join('')+'</div>';
  function ingredientRoute(catalog,p){return '<div class="mini-route">'+catalog.ingredientSlots(p).map(x=>'<span class="'+(!x.active?'is-locked':'')+'" title="Lv.'+x.unlock+' · '+e(x.id?catalog.ingredients.get(x.id).name:'未选择')+'"><small>Lv.'+x.unlock+'</small>'+(x.id?ingredientCount(catalog.ingredients.get(x.id),x.count):'<b>?</b>')+'</span>').join('')+'</div>';}
  function reservePlanCards(){
    const {catalog,state}=ctx.read();
    return state.plans.map(plan=>{const recipe=catalog.recipes.get(plan.recipeId);return '<article class="reserve-plan-card">'+button('remove-plan','×','quiet reserve-plan-remove','data-id="'+e(plan.id)+'" aria-label="移除'+e(recipe.name)+'预留"')+image(recipe.image,'','')+'<h3>'+e(recipe.name)+'</h3><b>× '+plan.servings+'</b><small>'+e(ctx.planReadiness(plan))+'</small></article>';}).join('')+'<button type="button" class="reserve-plan-add" data-dialog="reservePlanDialog" aria-haspopup="dialog"><span aria-hidden="true">+</span><strong>添加预留</strong></button>';
  }
  function mealStrategyFields(state){
    const target=state.settings.mealTargetId;
    const targetId=ctx.read().catalog.recipes.get(target)?.type===state.dishType?target:'';
    const selected=state.settings.mealStrategy;
    const strategy=selected==='target'&&!targetId?'balanced':selected;
    const options=Object.entries(MEAL_STRATEGIES).map(([id,label])=>'<option value="'+id+'"'+(strategy===id?' selected':'')+'>'+label+'</option>').join('');
    const description='综合规划兼顾能量与练级。能量优先比较整周收益。均衡练级优先等级低、本周做得少的菜。定向练级优先给所选菜谱积累经验。';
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
    const start=recorded===null?'尚无背包记录，从当前时间算起':'上次背包更新 '+dateFormat.format(recorded)+' '+clockFormat.format(recorded);
    const prediction=forecast.available||!timing.hours?'预测时长 '+duration:'按已记录库存规划';
    return {
      clock:clockFormat.format(timing.at),
      date:timing.at.toDateString()===now.toDateString()?'':dateFormat.format(timing.at),
      help:start+'\n'+prediction,
      mealLabel:timing.laterMeal?'下一餐':'本餐',
      prepareAction:timing.laterMeal?'prepare-current-meal':'prepare-next-meal',
      prepareLabel:timing.laterMeal?'准备本餐':'准备下一餐',
      capacity:'锅容量 · '+potCapacity(preparationState(catalog,state,{forecastAt:timing.at},now).settings).total,
      supply:ctx.weekViews.supply(timing.hours,forecast)
    };
  }
  return {
    modal,reservePlanCards,foodMealRecipe,foodTiming,
    trainingAdvice(advice){
      const {catalog,draft}=ctx.read();
      const detail=(text,slot)=>{
        const ingredient=slot&&catalog.ingredients.get(slot.id);
        return '<div class="training-detail"><span>'+e(text)+'</span>'+
          (ingredient?countWithName(ingredient,slot.count):'')+'</div>';
      };
      const note=advice.note?detail(advice.note,advice.slot):'';
      const later=advice.later?detail('Lv.'+advice.later.level+' '+advice.later.detail,advice.later.slot):'';
      const evolves=advice.routes.length?opener('evolutionDialog',advice.routes.length>1?'进化方向':'进化路线',icon('energy')):'';
      return '<section class="training-card"><div class="training-heading"><strong class="training-action">'+e(advice.action)+'</strong>'+
        (TRAINING_LABELS[advice.tier]?trainingBadge(advice.tier):'')+'</div>'+note+(advice.materials?evolutionMaterials(catalog,draft.speciesId,advice.materials):'')+later+
        '<div class="training-actions">'+evolves+opener('trainingSkills','技能强化',icon('strength'))+'</div></section>'+trainingSkills(advice,mainSkillDetails(catalog,draft).icon);
    },
    teamLoading() {
      const {state}=ctx.read(),members=state.currentTeam.map(id=>state.profiles.find(p=>p.id===id)).filter(Boolean);
      return '<div class="team-loading" role="status" aria-live="polite" aria-busy="true"><div class="team-loading-art" aria-hidden="true">'+(members.length?members.map(p=>monImage(p,'')).join(''):image('img/misc/team.png','',''))+'</div><strong>正在搭配队伍</strong><span>比较树果、食材与料理收益</span>'+loadingDots+'</div>';
    },
    teamResults(result) {
      const {catalog,state,currentTeamReport,teamType}=ctx.read(),mode=state.settings.teamMode;
      const objective=mode==='berries'?'树果能量':mode==='ingredients'?'食材基础能量':'总能量';
      const name=p=>p.nickname||catalog.pokemon.get(p.speciesId).name;
      const member=id=>state.profiles.find(p=>p.id===id);
      const note=(messages)=>messages?.length?'<p class="team-incomplete">'+e(messages.join('；'))+'</p>':'';
      const teamIcon='img/misc/team.png',viewBox='<button type="button" class="primary" data-page="box">查看盒子</button>';
      if(!state.profiles.length)return emptyState(teamIcon,'盒子暂无伙伴',button('new-profile','添加伙伴','primary'));
      if(!state.profiles.some(p=>p.eligible!==false))return emptyState(teamIcon,'暂无参选伙伴',viewBox);
      if(!result)return emptyState(teamIcon,'',button('recommend','推荐队伍','primary'));
      let html=note(result.teams.length&&result.missingSlots?['可推荐 '+(5-result.missingSlots)+' 只伙伴']:[]);
      if(result.blockedTarget){
        const {name,required,capacity,competing}=result.blockedTarget;
        html+=note([competing?'「'+name+'」的主料会优先做成「'+competing+'」。':'「'+name+'」需要 '+required+' 个锅位，平日容量为 '+capacity+'。']);
      }
      if(result.invalid?.length)html+='<div class="team-excluded"><span>'+result.invalid.length+' 只无法参与推荐</span>'+help(result.invalid.map(x=>x.name+'：'+x.missing.join('、')).join('；'),'未参与推荐的原因')+'</div>';
      if(!result.teams.length)return html+emptyState(teamIcon,'暂无可推荐的伙伴',viewBox);
      const swap=(ids,label)=>'<div class="team-swap-side"><small>'+label+'</small><div>'+ids.map(id=>member(id)).filter(Boolean).map(p=>'<span title="'+e(name(p))+'">'+monImage(p,'')+'<span>'+e(name(p))+'</span></span>').join('')+'</div></div>';
      return html+result.teams.map((team,i)=>{
        const added=team.ids.filter(id=>!state.currentTeam.includes(id)),removed=state.currentTeam.filter(id=>!team.ids.includes(id)),isCurrent=!added.length&&!removed.length;
        const recipes=new Map();for(const meal of team.cooking.meals){const item=recipes.get(meal.id)||{...meal,count:0};item.count+=meal.servings??1;recipes.set(meal.id,item);}
        const meals=[...recipes.values()].map(meal=>{
          const recipe=catalog.recipes.get(meal.id)||mixedRecipe(teamType);
          const count=meal.count<.01?'<0.01':ctx.fmt(Math.floor(meal.count*100+1e-7)/100,2);
          return '<span class="team-meal">'+image(recipe.image||'img/mainskill/pot.png','','')+
            '<span>'+e(meal.name)+'</span><b>×'+e(count)+'</b></span>';
        }).join('');
        const difference=!isCurrent&&currentTeamReport?.available?Math.round(team.score-currentTeamReport.score):0;
        const delta=difference===0?'':'<span class="team-delta '+(difference<0?'negative':'')+'" aria-label="相对当前队伍'+(difference>0?'增加':'减少')+ctx.fmt(Math.abs(difference))+'">'+(difference>0?'+':'−')+ctx.fmt(Math.abs(difference))+'</span>';
        const metric=(src,label,value)=>'<div>'+image(src,'','')+'<span><small>'+label+'</small><b>'+ctx.fmt(value)+'</b></span></div>';
        const supply=Object.entries(team.ingredients).filter(([,n])=>n>0).map(([id,n])=>{const ing=catalog.ingredients.get(id);return ingredientCount(ing,ctx.fmt(n,1));}).join('');
        return '<article class="team-result"><header class="team-result-heading"><h2>'+(i===0?'推荐队伍':'备选 '+i)+'</h2><div class="team-score"><span><strong>'+ctx.fmt(team.score)+'</strong>'+delta+'</span><small>'+objective+' / 日</small></div></header>'+
          '<div class="team-members">'+team.members.map((m,index)=>'<div class="member">'+(index===0?'<span class="member-captain">队长</span>':'')+monImage(m.profile,'')+'<span>'+e(name(m.profile))+'</span><small>Lv.'+m.profile.level+'</small></div>').join('')+'</div>'+
          '<h3 class="team-section-title">每日能量</h3><div class="team-energy">'+metric('img/mainskill/berries.png','树果',team.berryEnergy)+metric('img/mainskill/strength.png','技能',team.skillEnergy)+metric('img/mainskill/pot.png','料理',team.cookingEnergy)+'</div>'+
          (!isCurrent?'<h3 class="team-section-title">更换方案</h3><div class="team-swaps">'+swap(added,'换上')+swap(removed,'换下')+'</div>':'')+
          (meals?'<h3 class="team-section-title">日均料理 '+help('按平日锅容量和队伍产出折算，可跨天攒料。实际做哪道菜以背包为准。','日均料理说明')+'</h3><div class="team-meals">'+meals+'</div>':'')+
          '<div class="team-supply-heading"><h3 class="team-section-title">食材收益 / 日</h3>'+help(['普通帮忙预计产出，不包含随机技能食材和食材券。',...(team.warnings||[])].join(' '),'食材供给说明')+'</div><div class="team-result-supply">'+supply+'</div>'+
          '<div class="team-result-actions">'+button('use-recommended',isCurrent?'已是当前队伍':'设为当前队伍',!isCurrent&&i===0?'primary':'','data-index="'+i+'"'+(isCurrent?' disabled':''))+'</div></article>';
      }).join('');
    },
    profileActions() {
      return '<div class="game-topline"><div class="game-top-actions game-top-actions-spread">'+
        button('new-profile','录入另一只','quiet')+
        '<button type="button" class="quiet" data-import="pokemon">导入宝可梦</button></div></div>';
    },
    profile() {
      const {catalog,state,draft:p}=ctx.read(),s=catalog.pokemon.get(p.speciesId);
      const carry=carryCapacity(catalog,p),interval=p.observedFrequency||(p.level&&p.nature?actualFrequency(catalog,p):null);
      const traits='<div class="partner-traits"><div class="nature-picker">'+select('nature','性格',[{id:'',name:'未选择'},...catalog.natures.values()],p.nature||'')+'</div></div>';
      const ribbon='<div class="ribbon-picker">'+select('ribbon','睡眠缎带',[{id:0,name:'未佩戴'},{id:1,name:'200 小时'},{id:2,name:'500 小时'},{id:3,name:'1000 小时'},{id:4,name:'2000 小时'}],p.ribbon)+'</div>';
      const helping='<div class="partner-helping"><div class="frequency-summary"><span>携带上限 '+help('按图鉴、进化加成、副技能和缎带估算；可在更多资料中填写面板值校正。')+'</span><strong>'+(carry==null?'—':ctx.fmt(carry)+' 个')+'</strong></div><div class="frequency-summary"><span>帮忙间隔</span><strong>'+(interval?ctx.fmt(Math.floor(interval/60))+'分'+interval%60+'秒':'—')+'</strong></div></div>';
      const details='<div class="field-grid profile-details">'+input('nickname','昵称（可不填）',p.nickname)+'<div class="gender-picker">'+select('gender','性别',[{id:'',name:'未记录',symbol:'—'},{id:'male',name:'雄性',symbol:'♂'},{id:'female',name:'雌性',symbol:'♀'}],p.gender||'')+'</div>'+number('carry','面板携带上限',p.carry,1,200)+number('observedFrequency','面板间隔 / 秒',p.observedFrequency,1,30000,'','填写不含外部加成的个人面板间隔。好营地、EX 与其他队员的帮手奖励另算；评估其他等级时改用图鉴推算。')+number('sleepHours','共同睡眠 / 小时',p.sleepHours,0,100000,'step="0.1"','用于核对进化条件；未填写时，只在缎带已能证明达到要求时判定满足。')+'<div class="field appearance-field"><span class="field-caption">外观</span>'+checkbox('shiny','异色',p.shiny)+'</div></div>';
      const ingredientSlots='<div class="section-caption"><h3>食材槽</h3></div><div class="ingredient-slot-grid">'+INGREDIENT_UNLOCKS.map((n,i)=>'<div class="ingredient-slot '+(p.level&&p.level<n?'slot-locked':'')+'">'+select('ing'+i,'Lv.'+n,[{id:'',name:'未选择'},...s.ingredientOptions[i].map(x=>({id:x.id,name:catalog.ingredients.get(x.id).name,quantity:x.count}))],p.ingredients[i]||'',{locked:Boolean(p.level&&p.level<n)})+'</div>').join('')+'</div>';
      const evolvable=evolutionTargets(catalog,p).length>0;
      return '<section class="game-panel partner-sheet"><div class="partner-picker">'+select('species','选择宝可梦',[...catalog.pokemon.values()],p.speciesId)+'</div><div class="quick-levels">'+number('level','宝可梦等级',p.level,1,100)+ribbon+'</div>'+berryCard(catalog,p)+ingredientSlots+helping+mainSkillCard(catalog,p)+'<div class="section-caption"><h3>副技能</h3></div>'+skills(catalog,p)+traits+'<div class="profile-minor-actions">'+(evolvable?opener('evolutionDialog','进化路线'):'')+opener('profileDetails','更多资料',icon('energy'))+'</div><div class="actions main-actions">'+button('judge','查看培养建议','primary')+button('save-profile',p.id?'保存修改':'保存到盒子')+'</div>'+modal('profileDetails','更多资料',details,'<button type="button" class="primary" data-dialog-close>完成</button>','data-profile-dialog')+(evolvable?evolutionDialog(catalog,p,forecastSettings(state)):'')+'</section>';
    },
    food(result,timing,now) {
      const {catalog,state,foodDraft}=ctx.read(),type=state.dishType,all=[...catalog.ingredients.values()],stock=all.filter(x=>(state.inventory[x.id]||0)>0),total=Object.values(state.inventory).reduce((a,x)=>a+x,0);
      const chips=stock.map(x=>ingredientCount(x,state.inventory[x.id])).join('');
      const bag=modal('inventoryDialog','食材背包','<label class="dialog-search-label"><input type="search" data-filter="bagInventory" placeholder="搜索食材" aria-label="搜索背包食材"></label><div id="bagInventory" class="bag-grid">'+all.map(x=>foodTile(x,'data-inventory',state.inventory[x.id]||0)).join('')+filterEmpty()+'</div>',button('save-inventory','保存库存','primary'));
      const plans=reservePlanCards();
      const reserve=modal('reserveDialog','自选预留','<div class="section-caption"><h3>按菜谱预留</h3></div><div id="reservePlanGrid" class="reserve-plan-grid" aria-live="polite">'+plans+'</div><details class="plain"><summary>按食材保留</summary><div class="bag-grid reserve-bag">'+all.map(x=>foodTile(x,'data-minimum',state.minimum[x.id]||0)).join('')+'</div></details>',button('clear-reserves','清除预留','quiet')+button('save-minimum','保存预留','primary'));
      const planEditor=modal('reservePlanDialog','添加菜谱预留','<div class="reserve-editor">'+select('reserveRecipe','菜谱',[...catalog.recipes.values()].sort((a,b)=>(a.order||0)-(b.order||0)),catalog.data.recipes[0].id)+number('reserveServings','份数',1,1,21)+'</div>','<button type="button" data-dialog-close>取消</button>'+button('add-plan','确认添加','primary'));
      const currentPlans=state.plans.filter(x=>catalog.recipes.get(x.recipeId).type===type);
      const mealOptions='<div class="meal-options">'+select('currentPlan','使用的预留计划',[{id:'',name:'未指定'},...currentPlans.map(x=>({id:x.id,name:catalog.recipes.get(x.recipeId).name+' ×'+x.servings}))],foodDraft.currentPlanId)+checkbox('avoidRecipe','避免追加成其他菜谱',foodDraft.avoidOtherRecipes)+'</div>';
      const conditions=modal('foodConditions','本餐条件',mealStrategyFields(state)+ctx.capacityForm(mealOptions,now),button('save-food-conditions','保存条件','primary'));
      const reserveCount=state.plans.length+Object.values(state.minimum).filter(n=>n>0).length;
      const levelRecipes=[...catalog.recipes.values()].sort((a,b)=>Number(b.type===type)-Number(a.type===type)||(a.order||0)-(b.order||0));
      const levels=modal('recipeLevelsDialog','菜谱等级','<div class="recipe-levels-toolbar"><label class="dialog-search-label"><input type="search" data-filter="recipeLevelsGrid" placeholder="搜索菜谱" aria-label="搜索菜谱等级"></label><button type="button" data-import="recipes">导入菜谱截图</button></div><div id="recipeLevelsGrid" class="recipe-levels-grid">'+levelRecipes.map(recipe=>'<article class="recipe-level-tile" data-filter-text="'+e(recipe.name+' '+(recipe.aliases||[]).join(' '))+'">'+image(recipe.image,'','')+'<strong>'+e(recipe.name)+'</strong><label class="recipe-level-input"><span>等级</span><input id="recipe-level-'+recipe.id+'" data-recipe-level="'+recipe.id+'" type="number" inputmode="numeric" min="1" max="70" value="'+(state.settings.recipeLevels[recipe.id]||1)+'" aria-label="'+e(recipe.name)+'等级"></label></article>').join('')+filterEmpty()+'</div>',button('save-recipe-levels','保存等级','primary'));
      const forecast=foodTiming(timing,now);
      const prepare=button(forecast.prepareAction,forecast.prepareLabel,'','id="prepareMealTime"'+(timing.currentMealDone?' hidden':''));
      const clock='<div class="field cooking-time"><span class="field-caption"><label for="cookingTime">料理时间</label>'+
        help(forecast.help,'食材预测说明')+'<small id="cookingTimeDate"'+(forecast.date?'':' hidden')+'>'+e(forecast.date)+'</small></span>'+
        '<input id="cookingTime" type="time" step="60" value="'+e(forecast.clock)+'"></div>';
      const preparation='<div class="forecast-preparation">'+clock+prepare+'</div>'+
        button('plan-meal','规划'+forecast.mealLabel,'primary meal-plan-action','id="planMeal"');
      return '<div class="game-topline"><h2>食材规划</h2><div class="game-top-actions"><button type="button" class="game-entry" data-import="inventory">'+icon('ingredients')+'<span>更新背包</span><small>'+total+'</small></button>'+opener('reserveDialog',reserveCount?'预留 · '+reserveCount:'预留',icon('stockpile_strength'))+'</div></div><div class="stock-preview">'+(chips||'<span class="stock-empty">'+icon('ingredients')+(inventoryTime(state)===null?'未记录背包':'背包为空')+'</span>')+'</div><div class="split game-split"><section class="game-panel cooking-sheet"><input type="hidden" id="dishType" value="'+type+'"><div class="meal-choice-heading"><span>'+e(DISH_TYPES[type])+'</span><div><button type="button" class="quiet" data-dialog="recipeLevelsDialog">菜谱等级</button><button type="button" class="quiet" data-dialog="weekDialog">本周设置</button></div></div>'+foodMealRecipe(forecast.mealLabel)+opener('foodConditions',forecast.capacity,icon('pot'))+forecast.supply+preparation+'</section><section class="game-panel result-panel" id="mealResult">'+result+'</section></div>'+bag+reserve+planEditor+conditions+levels+recipeSupplyDialog({...ctx,modal},now);
    },
    team(result) {
      const {catalog,state,locked,teamTarget,teamType,currentTeamReport,teamActivity,hasTeamResult}=ctx.read();
      const options=[{id:'',name:'选择队员'},...state.profiles.map(p=>({id:p.id,name:p.nickname||catalog.pokemon.get(p.speciesId).name}))];
      const slots=Array.from({length:5},(_,i)=>'<div class="team-slot"><small>'+(i===0?'队长':'位置 '+(i+1))+'</small>'+select('member'+i,i===0?'队长':'队员 '+(i+1),i===0?[{id:'',name:'选择队长'},...options.slice(1)]:options,state.currentTeam[i]||'')+'</div>').join('');
      const lockBody=state.profiles.filter(p=>p.eligible).map(p=>'<label class="collect-tile lock-tile"><input type="checkbox" data-locked="'+e(p.id)+'"'+(locked.has(p.id)?' checked':'')+'>'+monImage(p,'')+'<strong>'+e(p.nickname||catalog.pokemon.get(p.speciesId).name)+'</strong><small>Lv.'+(p.level||'?')+'</small></label>').join('');
      const locks=modal('teamLocks','锁定伙伴',lockBody?'<div class="collect-grid">'+lockBody+'</div>':emptyState('img/misc/team.png',state.profiles.length?'暂无参选伙伴':'盒子暂无伙伴'),'<button type="button" class="primary" data-dialog-close>完成</button>');
      const goals=modal('teamGoals','目标料理',select('targetRecipe','目标料理',[{id:'',name:'未指定'},...recipeChoices(teamType,false)],teamTarget),'<button type="button" class="primary" data-dialog-close>完成</button>');
      const objective=state.settings.teamMode==='berries'?'树果能量':state.settings.teamMode==='ingredients'?'食材基础能量':'总能量';
      const info=teamActivity?.labels.length?describeTeamEffects(teamActivity.effects,catalog):'';
      const activity=teamActivity?.labels.length?'<span class="team-context-chip team-activity">'+
        image(calendarIcon({title:teamActivity.labels[0]}),'','')+
        e(teamActivity.labels.join(' · '))+(info?help(info,'活动加成'):'')+'</span>':'';
      const sources=[currentTeamReport?.members?.length?'当前队伍':'',currentTeamReport?.goPlus?'睡帽皮卡丘':''].filter(Boolean);
      const currentEnergy=currentTeamReport?.available?'<span class="current-team-energy"><strong>'+ctx.fmt(currentTeamReport.score)+'</strong><small>'+objective+' / 日</small>'+help('按'+sources.join('和')+'的稳定产出估算。','当前队伍能量说明')+'</span>':currentTeamReport?.missing?help(currentTeamReport.missing.join('；'),'队伍收益待核对'):'';
      const modes='<div class="recommend-modes">'+[['balanced','综合'],['berries','树果'],['ingredients','食材']].map(([id,label])=>button('team-mode',label,'','data-value="'+id+'" aria-pressed="'+(state.settings.teamMode===id)+'"')).join('')+'</div>';
      const goPlus='<div class="go-plus-controls"><div>'+checkbox('goPlusEnabled','GO Plus+',state.settings.goPlusEnabled)+help('睡帽皮卡丘作为额外帮手，按友好度计入树果和食材；不占五人位置，不计转补给站奖励。','GO Plus+ 计算说明')+'</div>'+(state.settings.goPlusEnabled?'<div class="go-plus-level"><label for="goPlusLevel">友好度</label>'+ctx.countInput('goPlusLevel','GO Plus+ 友好度',state.settings.goPlusLevel,1,20)+'</div>':'')+'</div>';
      const rerun='<div class="actions main-actions" id="rerunTeam"'+(hasTeamResult?'':' hidden')+'>'+button('recommend','重新推荐','primary')+'</div>';
      const dish='<span class="team-context-chip">'+image(mixedRecipe(teamType).image||'img/mainskill/pot.png','','')+
        e(teamType==='all'?'所有料理':DISH_TYPES[teamType])+'</span>';
      const header='<div class="game-topline"><h2>组队推荐</h2><div class="game-top-actions team-context">'+activity+dish+'</div></div>';
      return header+'<section class="game-panel"><input type="hidden" id="teamType" value="'+teamType+'"><div class="team-strategy">'+modes+help('综合比较树果、主技能与三餐能量；树果方向比较树果能量；食材方向比较普通帮忙食材的基础能量。锁定伙伴会保留在推荐中。')+'<button type="button" class="quiet team-goal-entry" data-dialog="teamGoals"'+(state.settings.teamMode==='berries'?' hidden':'')+'>'+e(teamTarget?catalog.recipes.get(teamTarget).name:'目标料理')+'</button></div><div class="section-caption current-team-caption"><div class="current-team-heading"><h3>本周队伍</h3>'+currentEnergy+'</div><div class="team-heading-actions">'+opener('teamLocks','锁定伙伴',image('img/misc/team.png','','game-icon'))+'</div></div><div class="current-team-slots">'+slots+'</div>'+goPlus+rerun+'</section><section id="teamResults" class="game-team-results">'+result+'</section>'+goals+locks;
    },
    box() {
      const {catalog,state,boxFilters,boxSearch}=ctx.read();
      const {specialties,berries,ingredients,shiny,minScore}=boxFilters;
      const positions=new Map(state.currentTeam.map((id,index)=>[id,index]));
      const rank=id=>positions.get(id)??positions.size;
      const profiles=state.profiles.filter(profile=>{
        const species=catalog.pokemon.get(profile.speciesId);
        return (!shiny||profile.shiny)&&(!specialties.length||specialties.includes(species.specialty))&&
          (!berries.length||berries.includes(species.berry))&&(!ingredients.length||profile.ingredients.some(id=>ingredients.includes(id)));
      }).sort((a,b)=>rank(a.id)-rank(b.id));
      const cards=profiles.map(p=>{
        const s=catalog.pokemon.get(p.speciesId),g=grade(catalog,p,30,state.settings.threshold);
        const score=g.available&&g.score!==null?ctx.fmt(g.score,1):null;
        if(minScore!==null&&(score===null||Number(score)<minScore))return '';
        const gradeLabel=g.available&&g.score===null?'':'<span class="card-grade">'+(score??(s.available?'待补':'参数待补'))+'</span>';
        return '<article class="partner-card" data-filter-text="'+e([p.nickname,s.name,s.key,...s.aliases].join(' '))+'"><div class="partner-card-badges">'+specialtyTag(s)+(positions.has(p.id)?'<span class="on-team">上阵中</span>':'')+'</div><button type="button" class="partner-card-main" data-action="edit-profile" data-id="'+e(p.id)+'">'+monImage(p,'')+'<strong>'+e(p.nickname||s.name)+'</strong><small>Lv.'+(p.level||'?')+(p.nickname?' · '+e(s.name):'')+'</small>'+berryLabel(catalog,p)+gradeLabel+'</button>'+ingredientRoute(catalog,p)+'<div class="partner-card-actions"><label class="checkbox"><input type="checkbox" data-eligible="'+e(p.id)+'" aria-label="'+e(p.nickname||s.name)+'允许组队"'+(p.eligible?' checked':'')+'>参与组队</label>'+button('remove-profile','移出','quiet danger','data-id="'+e(p.id)+'"')+'</div></article>';
      }).join('');
      const filterCount=specialties.length+berries.length+ingredients.length+Number(shiny)+Number(minScore!==null);
      const toolbar='<div class="box-toolbar"><div class="box-search-actions">'+
        '<input id="boxSearch" type="search" data-filter="pokemonBox" value="'+e(boxSearch)+'" placeholder="搜索名字 / 昵称" aria-label="搜索盒子伙伴">'+
        '<button type="button" class="box-filter-trigger" data-dialog="boxFilterDialog" aria-haspopup="dialog"'+(filterCount?' data-active':'')+'>筛选'+(filterCount?' · '+filterCount:'')+'</button></div>'+
        opener('boxSettings','留用线 '+state.settings.threshold,icon('helps'))+'</div>';
      const grid=state.profiles.length?cards+filterEmpty(Boolean(cards)):'<div class="box-empty">'+image('img/misc/box.png','','')+button('new-profile','添加伙伴')+'</div>';
      return '<div class="game-topline"><h2>我的伙伴 <span class="count-bubble">'+state.profiles.length+'</span></h2>'+
        '<div class="game-top-actions"><button type="button" data-import="pokemon-batch">批量导入</button>'+
        button('new-profile','添加伙伴','primary')+'</div></div>'+
        toolbar+'<div id="pokemonBox" class="partner-card-grid">'+grid+'</div>'+boxFilterDialog(catalog,boxFilters)+
        modal('boxSettings','留用线',number('threshold','个人留用线',state.settings.threshold,0,100),button('save-threshold','保存留用线','primary'));
    }
  };
}
