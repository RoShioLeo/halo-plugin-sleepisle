import { Catalog, UNLOCKS, INGREDIENT_UNLOCKS, normalizeName } from './core/catalog.js';
import {chevronRightIcon,cloudDownloadIcon,folderIcon,loadingDots} from './icons.js';
import {lineGrade} from './core/evolution-grade.js';
import { production,profileAtLevel } from './core/math.js';
import {changeProfileSpecies} from './core/evolution.js';
import {compareGrowth,growthContext,growthPlan} from './core/growth.js';
import {growthGroup} from './growth-view.js';
import {evaluateTeam} from './core/team.js';
import {trainingAdvice,trainingContext,TRAINING_LEVEL_CAP} from './core/training-advice.js';
import {completedMealSlots,localMealSlot,localMealTime,mealWindow,previousMealWindow} from './core/meal-planner.js';
import { DISH_TYPES, getRecipe, mixedRecipe } from './core/food.js';
import { Store, validateState } from './core/storage.js';
import { mergeProfileEdits } from './core/profile-edits.js';
import {replaceSingleMeal,selectSingleMeal,materializeSingleMeal,needsNewMeal} from './core/single-meal.js';
import {mealRecipeChoice} from './core/meal-selection.js';
import {cookingTimeAt,earlierMealUses,inventoryTime,inventoryHours,nextMealPreparation,previousMealTime,preparationTiming,planningPreparation,savedPreparation} from './core/preparation.js';
import { AccountStore,AccountTransport } from './core/account.js';
import {bagSnapshot,confirmedRecipeLevels} from './core/recognition.js';
import {recognizeCapture,recognizePokemonGroup,regroupPokemonBatch} from './core/capture-recognition.js';
import { PicturePicker,ingredientCount } from './picker.js';
import { FormDraft,canRefreshView } from './form-draft.js';
import { ArchiveSync } from './archive-sync.js';
import { createGameViews,subskillTone,exhaustedExtras,mealStrategyHelp } from './game-view.js';
import {createNavigation} from './core/navigation.js';
import {createCaptureGallery} from './capture-gallery.js';
import { createWeekViews } from './week-view.js';
import { EventCalendarView } from './calendar-view.js';
import {activeTeamRules,teamEventSettings} from './core/team-event-rules.js';
import { CalendarAdmin } from './calendar-admin.js';
import { SPECIALTY_LABELS,SPECIALTY_ICONS } from './core/pokemon-details.js';
import { ISLANDS,islandById,switchIsland,rememberIsland,weekKey,weekNeedsUpdate,currentForecast,forecastSettings,waitForIngredients,potExpansionPresets } from './core/week.js';
import {setupInstall} from './pwa.js';
import {CAPTURE_LIMITS,SHARE_LIMITS,validateCaptureFiles,SHARE_KINDS} from './core/share-import.js';
import {readSharedBatch,changeSharedKind,dropSharedBatch} from './core/share-inbox.js';
import {renderPokemonBatch} from './pokemon-batch-view.js';

const $=id=>document.getElementById(id);
const e=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=(n,d=0)=>n==null?'—':Number(n).toLocaleString('zh-CN',{maximumFractionDigits:d});
const option=(value,label,selected)=>'<option value="'+e(value)+'"'+(String(value)===String(selected)?' selected':'')+'>'+e(label)+'</option>';
const select=(id,label,items,value,options={})=>picturePicker.field(id,label,items,value,options);
const input=(id,label,value,extra='')=>'<label class="field">'+e(label)+'<input id="'+id+'" value="'+e(value)+'" '+extra+'></label>';
const countInput=(id,label,value,min=0,max=9999,extra='')=>'<span class="number-stepper"><button type="button" data-step="'+id+'" data-direction="-1" aria-label="减少'+e(label)+'">−</button><input id="'+id+'" aria-label="'+e(label)+'" value="'+e(value)+'" type="number" min="'+min+'" max="'+max+'" '+extra+'><button type="button" data-step="'+id+'" data-direction="1" aria-label="增加'+e(label)+'">+</button></span>';
const number=(id,label,value,min=0,max=9999,extra='',hint='')=>'<div class="field"><span class="field-caption"><label for="'+id+'">'+e(label)+'</label>'+(hint?help(hint):'')+'</span>'+countInput(id,label,value,min,max,extra)+'</div>';
const checkbox=(id,label,checked)=>'<label class="checkbox"><input type="checkbox" id="'+id+'"'+(checked?' checked':'')+'>'+e(label)+'</label>';
const button=(action,label,cls='',extra='')=>'<button type="button" data-action="'+action+'" class="'+cls+'" '+extra+'>'+e(label)+'</button>';
const notice=(messages,error=false)=>messages?.length?'<div class="notice'+(error?' error':'')+'"><ul>'+messages.map(x=>'<li>'+e(x)+'</li>').join('')+'</ul></div>':'';
let helpSequence=0;
const infoIcon='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 10.5V17"/><circle cx="12" cy="7" r="1" fill="currentColor" stroke="none"/></svg>';
const helpText=text=>String(text??'').trimEnd().replace(/[。．.]+$/u,'');
const help=(text,label='查看说明',graphic=infoIcon)=>{const id='help-'+(++helpSequence);return '<span class="inline-help" tabindex="0" role="img" aria-label="'+e(label)+'" aria-describedby="'+id+'">'+graphic+'<span class="help-popup" popover="manual" role="tooltip" id="'+id+'">'+e(helpText(text))+'</span></span>';};
let activeHelp=null;
function hideHelp(){const popup=activeHelp?.querySelector('.help-popup');if(popup?.isConnected&&popup.matches(':popover-open'))popup.hidePopover();activeHelp=null;}
function showHelp(trigger){
  if(activeHelp!==trigger)hideHelp();activeHelp=trigger;
  const popup=trigger.querySelector('.help-popup');if(!popup.matches(':popover-open'))popup.showPopover();
  const anchor=trigger.getBoundingClientRect(),box=popup.getBoundingClientRect(),width=document.documentElement.clientWidth;
  const bounds=trigger.closest('.main-skill-card')?.getBoundingClientRect()||anchor;
  popup.style.left=Math.max(16,Math.min(anchor.left,width-box.width-16))+'px';
  popup.style.top=(bounds.bottom+8+box.height<=innerHeight-16?bounds.bottom+8:Math.max(16,bounds.top-box.height-8))+'px';
}
document.addEventListener('pointerover',event=>{const trigger=event.target.closest('.inline-help');if(trigger&&!trigger.contains(event.relatedTarget))showHelp(trigger);});
document.addEventListener('pointerout',event=>{const trigger=event.target.closest('.inline-help');if(trigger&&!trigger.contains(event.relatedTarget)&&!trigger.matches(':focus'))hideHelp();});
document.addEventListener('focusin',event=>{if(event.target.matches('.inline-help'))showHelp(event.target);});
document.addEventListener('focusout',event=>{if(event.target.matches('.inline-help')&&!event.target.matches(':hover'))hideHelp();});
document.addEventListener('keydown',event=>{if(event.key==='Escape'&&activeHelp){hideHelp();event.preventDefault();}});
document.addEventListener('scroll',()=>{if(activeHelp?.isConnected)showHelp(activeHelp);else hideHelp();},true);
window.addEventListener('resize',()=>{if(activeHelp?.isConnected)showHelp(activeHelp);});
function archiveStatusContent(local,name=''){
  const shape=local?'<rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 21h8m-4-4v4"/>':'<path d="M6 18h11a4 4 0 0 0 .3-8A6 6 0 0 0 6 8a5 5 0 0 0 0 10Z"/><path d="m9 13 2 2 4-4"/>';
  return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+shape+'</svg><span class="archive-label">'+e(local?'本机存档':'账号存档 · '+name)+'</span>'+help(local?'草稿仅存于此浏览器，登录后可导入账号。':'登录同一账号即可同步存档。','存档说明');
}
let catalog,store,state,page='box',draft,evalLevel=30,judged=false,meal=null,recommendedRecipeId=null;
let aiStatus={canRecognize:false},recognition=null,recognitionId=null,gallery,busy=false;
let sharedBatchId=null;
let teamResult=null,teamResultKey=null,teamWorker=null,currentTeamReport=null,teamActivity=null,locked=new Set();
let teamChoice=0;
let boxSearch='',boxSort='team',boxFilters={specialties:[],berries:[],ingredients:[],shiny:false,minScore:null};
let navigation,trainingId=null;
const trainingPartner=()=>state.profiles.find(p=>p.id===trainingId)||
  state.profiles.find(p=>p.id===state.currentTeam[0])||state.profiles[0];
const evolutionMaterialChecks=new Map();
function evolutionMaterialKey(){
  const p=page==='judge'?draft:trainingPartner();
  return JSON.stringify([p?.id,p?.speciesId,p?.nature,p?.level,p?.ingredients,p?.subskills,p?.ribbon]);
}
const evolutionMaterials=()=>[...(evolutionMaterialChecks.get(evolutionMaterialKey())||[])];
let guestStore,picturePicker,gameViews,weekViews,eventCalendar,actionPending=false;
let islandAutoTimer=null,statusTimer=null;
let profileBaseline=null,archiveSync=null,remoteRenderPending=false;
const formDraft=new FormDraft(()=> $('content'),()=>picturePicker);
const statusBox=$('status');
const foodDraft={type:'',mealRecipe:'auto',currentPlanId:'',recipeLevel:1,avoidOtherRecipes:true,hours:null,forecastAt:null};let renderedFoodSlot,teamTarget='',teamType='';
let foodDraftPending=false;
const dialogSnapshots=new WeakMap();
const species=()=>[...catalog.pokemon.values()];
const ingredients=()=>[...catalog.ingredients.values()];
const profileName=p=>p.nickname||catalog.pokemon.get(p.speciesId)?.name||'未知';
const skillName=id=>catalog.subskills.get(id)?.name||'未确认';
const speciesLabel=s=>s.name+' · '+({Berries:'树果',Ingredients:'食材',Skills:'技能',All:'复合'}[s.specialty]||s.specialty)+(s.available?'':'（参数待补）');
function status(message,error=false,tone='success'){
  clearTimeout(statusTimer);
  statusBox.getAnimations({subtree:true}).forEach(animation=>animation.cancel());
  if(!message){if(statusBox.matches(':popover-open'))statusBox.hidePopover();statusBox.innerHTML='';if(!statusBox.isConnected)document.body.append(statusBox);return;}
  const icon=error?'<circle cx="12" cy="12" r="9"/><path d="M12 7v6m0 3v1"/>':tone==='info'?'<circle cx="12" cy="12" r="9"/><path d="M12 10v7m0-10v.5"/>':'<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>';
  const host=[...document.querySelectorAll('dialog[open]')].at(-1)||document.body;
  if(statusBox.parentElement!==host){if(statusBox.matches(':popover-open'))statusBox.hidePopover();host.append(statusBox);}
  statusBox.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+icon+'</svg><span>'+e(message)+'</span><button type="button" class="status-dismiss" aria-label="关闭提示"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="m6 6 12 12M6 18 18 6"/></svg></button><span class="status-countdown" aria-hidden="true"></span>';
  statusBox.dataset.error=String(error);statusBox.dataset.tone=tone;
  statusBox.querySelector('.status-dismiss').onclick=()=>status('');
  if(!statusBox.matches(':popover-open'))statusBox.showPopover();
  const duration=error?8000:4000;
  statusBox.querySelector('.status-countdown').animate([{transform:'scaleX(1)'},{transform:'scaleX(0)'}],{duration,easing:'linear',fill:'forwards'});
  statusTimer=setTimeout(()=>status(''),duration);
}
function reportFailure(error){const changed=error.code==='archive-changed';status(error.message,!changed,changed?'info':'success');}
async function perform(work){
  if(actionPending)return;
  actionPending=true;document.body.dataset.busy='true';$('content').setAttribute('aria-busy','true');
  const controls=[...document.querySelectorAll('button,input,select,textarea')].map(el=>({el,disabled:el.disabled}));
  controls.forEach(({el})=>el.disabled=true);
  try{return await work();}
  finally{
    controls.forEach(({el,disabled})=>{if(el.isConnected)el.disabled=disabled;});
    actionPending=false;delete document.body.dataset.busy;$('content').removeAttribute('aria-busy');
    flushArchiveRender();
  }
}
function image(path,alt='',cls='compact-img'){
  return path?'<img class="'+cls+'" src="'+e(path)+'?v='+e(catalog.data.version)+'" alt="'+e(alt)+'" loading="lazy">':'';
}
function monImage(p,cls='compact-img'){const s=catalog.pokemon.get(p.speciesId);return image(p.shiny?s.shinyImage||s.image:s.image,s.name,cls);}
function foodName(id){const x=catalog.ingredients.get(id);return '<span class="ingredient-name">'+image(x.image,x.name,'')+e(x.name)+'</span>';}
const val=id=>$(id)?.value;
const nullable=id=>val(id)===''||val(id)==null?null:Number(val(id));
const blank={id:'',name:'未确认'};
function readProfile(overrideSpecies=null) {
  if(!$('species'))return draft;
  return catalog.profile({id:draft?.id,speciesId:overrideSpecies||val('species'),nickname:val('nickname'),level:nullable('level'),
    nature:val('nature')||null,skillLevel:nullable('skillLevel'),carry:nullable('carry'),
    observedFrequency:nullable('observedFrequency'),ribbon:nullable('ribbon')||0,shiny:$('shiny').checked,
    subskills:UNLOCKS.map((_,i)=>val('sub'+i)||null),ingredients:INGREDIENT_UNLOCKS.map((_,i)=>val('ing'+i)||null),
    eligible:draft?.eligible!==false,gender:val('gender')||null,sleepHours:nullable('sleepHours'),notes:draft?.notes||''});
}
function productionView(p,level,reportedMissing=[]) {
  const projected=profileAtLevel(catalog,p,level),r=production(catalog,projected,forecastSettings(state));
  if(!r.available){
    const missing=r.missing.filter(reason=>!reportedMissing.includes(reason));
    return missing.length?'<p class="grade-missing">Lv.'+level+' '+e(missing.join('、'))+'</p>':'';
  }
  return '<h3>Lv.'+level+' 日均估算 '+help('帮忙倍率 ×'+fmt(state.settings.energyMultiplier,2)+'，白天每 '+fmt(state.settings.collectionHours,1)+' 小时收取，夜间停收 8.5 小时。'+(level!==p.level?'预览计入新解锁的食材和副技能，不含进化和种子。':''))+'</h3>'+
    '<div class="metrics"><div class="metric"><strong>'+fmt(r.rates.frequency)+'</strong><span>面板间隔 / 秒</span></div><div class="metric"><strong>'+fmt(r.triggers,2)+'</strong><span>技能次数 / 日</span></div><div class="metric"><strong>'+fmt(r.berries,1)+'</strong><span>树果 / 日</span></div></div>'+
    '<div class="section-caption"><h3>普通帮忙食材 / 日</h3></div><div class="ingredient-count-list">'+Object.entries(r.ingredients).map(([id,n])=>ingredientCount(catalog.ingredients.get(id),fmt(n,1))).join('')+'</div>'+
    '<p class="metadata">'+e(r.effect.name)+' · Lv.'+projected.skillLevel+' · '+(r.effect.amount==null?'特殊效果':fmt(r.effect.amount,1)+' / 次')+'</p>'+notice(r.warning?[r.warning]:[]);
}
let trainingArchive,trainingInputs,growthInputs,plansByPartner;
let growthFilter='all',growthSelected=false,growthScroll=0;
function refreshGrowth(){
  const settings=teamForecastSettings(state),activity=JSON.stringify(settings.teamEventEffects);
  if(trainingArchive===state&&trainingInputs.activity===activity)return;
  trainingArchive=state;
  trainingInputs={...trainingContext(catalog,{...state,settings,dishType:currentTeamDish(state,settings)}),activity};
  growthInputs=growthContext(catalog,trainingInputs);
  plansByPartner=new Map();
}
function planFor(p){
  if(!plansByPartner.has(p))plansByPartner.set(p,growthPlan(catalog,p,growthInputs));
  return plansByPartner.get(p);
}
function trainingFor(p){
  refreshGrowth();
  const advice=trainingAdvice(catalog,p,trainingInputs,{confirmedTargets:evolutionMaterials()});
  return {...advice,growth:growthPlan(catalog,p,growthInputs,advice)};
}
function renderTraining(){
  refreshGrowth();
  const plans=state.profiles.map(planFor).sort(compareGrowth);
  const group=growthGroup(plans,growthFilter);
  if(!group.length)growthFilter='all';
  const partner=group.find(x=>x.p.id===trainingId)?.p||group[0]?.p||plans[0]?.p;
  trainingId=partner?.id||null;
  const advice=partner?trainingFor(partner):null;
  const scroll=document.querySelector('.grow-list')?.scrollTop||0;
  $('content').innerHTML=gameViews.trainingPage(partner,advice,plans,growthFilter,growthSelected);
  const grades=$('trainingGrade');
  if(grades)grades.parentElement.addEventListener('toggle',()=>{
    if(grades.isConnected&&grades.parentElement.open&&!grades.childElementCount)renderPartnerGrade(partner,partner.level||30);
  });
  const list=document.querySelector('.grow-list');
  if(list)list.scrollTop=scroll;
}
function gradeDetails(partner,g,level,detailsOpen){
  const levels=[partner.level,25,30,50,60,TRAINING_LEVEL_CAP].filter((n,i,list)=>n&&list.indexOf(n)===i).sort((a,b)=>a-b);
  let details='<div class="grade-list">'+levels.map(n=>button('eval','Lv.'+n,'','data-level="'+n+'" aria-pressed="'+(n===level)+'"')).join('')+'</div>';
  if(g.available){
    if(g.score!==null)details+='<div class="grade-caption">Lv.'+g.level+' 路线最高 · '+e(catalog.pokemon.get(g.speciesId).name)+' '+
      help('显示当前形态与该等级可达进化形态中的最高分，按各自同种同等级的最高效率折算。进化条件以实际资料为准，日均产出按现有形态估算。','评分说明')+'</div>';
    details+='<div class="metrics">'+Object.entries({berry:'树果效率',ingredient:'食材效率',skill:'技能效率'}).map(([id,label])=>'<div class="metric"><strong>'+fmt(g.scores[id],1)+'</strong><span>'+label+'</span></div>').join('')+'</div>'+
      '<details class="training-grade" id="gradeDetails"'+(detailsOpen?' open':'')+'><summary>日均产出</summary>'+
      productionView(partner,level,g.missing)+'</details>';
  }
  return details;
}
function renderPartnerGrade(partner,level){
  const g=lineGrade(catalog,partner,level,state.settings.threshold);
  const slide=!!$('trainingGrade').childElementCount;
  $('gradeValue').textContent=g.score==null?'':'Lv.'+level+' · '+fmt(g.score,1)+' 分';
  const missing=g.score==null?'<p class="grade-caption">'+e(g.missing?.join('、')||'按用途比较')+'</p>':'';
  $('trainingGrade').innerHTML=gradeDetails(partner,g,level,$('gradeDetails')?.open)+missing;
  syncSegment('.grade-list',slide);
}
function gradeView(detailsOpen) {
  if(!judged)return '';
  const g=lineGrade(catalog,draft,evalLevel,state.settings.threshold);
  const details=gradeDetails(draft,g,evalLevel,detailsOpen);
  const advice=trainingFor(draft);
  const plan='<section class="training-plan">'+gameViews.trainingPlan(advice,draft)+'</section>';
  const save=draft.id?'':'<div class="actions main-actions assessment-save">'+button('save-profile','保存到盒子','primary')+'</div>';
  return gameViews.gradeSummary(g,advice)+plan+'<div class="assessment">'+details+'</div>'+save;
}
function renderJudge(slide=false){
  const detailsOpen=$('gradeDetails')?.open;
  const pathOpen=slide&&document.querySelector('.grow-path')?.open;
  const before=document.querySelector('.partner-sheet')?.getBoundingClientRect().top;
  $('content').innerHTML=gameViews.profileActions(judged,Boolean(draft.id),history.state?.from==='training')+'<div class="split game-split judge-layout'+(judged?' judged':'')+'">'+gameViews.profile(judged)+
    '<section id="gradePanel" class="game-panel result-panel" tabindex="-1">'+gradeView(detailsOpen)+'</section></div>';
  if(!judged&&before<0&&mobileLayout())window.scrollBy(0,document.querySelector('.partner-sheet').getBoundingClientRect().top-before);
  if(pathOpen)document.querySelector('.grow-path')?.setAttribute('open','');
  syncSegment('.grade-list',slide);formDraft.remember();
}
function updateProfile(next,field){
  const previous=draft;
  draft=next;
  if(draft.level!==previous.level)evalLevel=draft.level||30;
  if(field==='species'||field==='details'){
    const anchor=document.querySelector('.partner-sheet').getBoundingClientRect().top;
    renderJudge();
    if(field==='details'&&judged&&mobileLayout())window.scrollBy(0,document.querySelector('.partner-sheet').getBoundingClientRect().top-anchor);
    return;
  }
  // Preserve live inputs and action buttons: blur fires change before the pending click.
  const form=document.querySelector('.partner-sheet'),template=document.createElement('template');
  const anchor=form.getBoundingClientRect().top;
  template.innerHTML=gameViews.profile(judged);
  const refresh=['.partner-helping','.ingredient-slot-grid','.skill-ribbon','.main-skill-copy'];
  for(const selector of refresh){
    const current=form.querySelector(selector),updated=template.content.querySelector(selector);
    if(current&&updated)current.replaceWith(updated);
  }
  if(judged){
    const pathOpen=document.querySelector('.grow-path')?.open;
    $('gradePanel').innerHTML=gradeView($('gradeDetails')?.open);
    if(pathOpen)document.querySelector('.grow-path')?.setAttribute('open','');
    syncSegment('.grade-list',false);
    if(mobileLayout())window.scrollBy(0,form.getBoundingClientRect().top-anchor);
  }
  formDraft.remember();
}
function capacityForm(extra='',now=new Date()) {
  const settings={...state.settings,sunday:mealWindow(now).sunday},levels=potExpansionPresets(catalog,state);
  const expansionHelp='只填已生效的扩锅量，可叠加，做完本餐后清零。';
  const presets=levels.length?'<div class="pot-presets">'+levels.map(n=>'<button type="button" data-pot-add="'+n+'">+'+n+'</button>').join('')+'</div>':'';
  const expansion='<div class="field"><span class="field-caption"><label for="skillBonus">已生效扩锅</label>'+help(expansionHelp)+'<button type="button" class="quiet" data-pot-reset>清零</button></span>'+countInput('skillBonus','已生效扩锅',settings.skillBonus,0,200)+'</div>';
  const inputs='<div class="pot-inputs">'+number('basePot','基础锅容量',settings.basePot,1,1000)+expansion+presets+
    number('actualPot','游戏显示总容量',settings.actualPot,1,2000,'','填入后按此容量规划。更改基础锅容量或扩锅量后恢复自动计算。')+
    number('eventPotBonus','活动额外容量',settings.eventPotBonus,0,1000)+'</div>';
  const flags='<div class="pot-flags"><span id="potSunday" class="pot-flag"'+(settings.sunday?'':' hidden')+'>'+image('img/sunday.svg','','')+'<span>周日</span></span>'+(settings.goodCamp?'<span class="pot-flag" title="来自本周条件">'+image('img/misc/camp.png','','')+'<span>本周好露营券</span></span>':'')+'</div>';
  return '<div class="pot-controls">'+inputs+flags+extra+'</div>';
}
function recipeChoices(type,withMixed=true) {
  const list=[...catalog.recipes.values()].filter(r=>type==='all'||r.type===type).sort((a,b)=>(a.order||0)-(b.order||0));
  return withMixed?[mixedRecipe(type),...list]:list;
}
function renderInventory() {
  return '<div class="inventory-grid">'+ingredients().map(x=>'<div class="inventory-item">'+image(x.image,x.name,'')+
    '<label>'+e(x.name)+'<input type="number" min="0" max="9999" data-inventory="'+x.id+'" value="'+(state.inventory[x.id]||0)+'" aria-label="'+e(x.name)+'库存"></label></div>').join('')+'</div>';
}
function mealView(now=new Date()) {
  const header=label=>'<div class="meal-head"><div class="meal-title-line">'+label+'</div>'+
    '<button type="button" class="tool-action update-bag" data-import="inventory">更新背包</button></div>';
  if(!meal)return header('<h2>食材规划</h2>');
  const level='<div class="metric meal-level-metric">'+(catalog.recipes.has(meal.recipe.id)?countInput('currentRecipeLevel','当前菜谱等级',state.settings.recipeLevels[meal.recipe.id]||1,1,70,'inputmode="numeric"'):'<strong>—</strong>')+'<span>菜谱等级</span></div>';
  const plan=state.mealPlanning,slot=localMealSlot(plan),current=mealWindow(now).key;
  const previousMeal=slot===previousMealWindow(now).key,laterMeal=slot>current;
  const at=plan.previousAt||Date.parse(plan.forecastAt)>Date.parse(plan.createdAt)?localMealTime(plan):null;
  const time=mealWindow(slot).label;
  const title=meal.cooked?'已做这餐':previousMeal?'上一餐方案':laterMeal?'下一餐方案':slot<current?'历史方案':'本餐方案';
  const date=new Date(slot);
  const stamp=(previousMeal||laterMeal?date.getMonth()+1+'/'+date.getDate()+' ':'')+time;
  const timing=time?'<span class="meal-time">'+e(stamp)+(at?' <time datetime="'+e(at)+'">'+e(new Date(at).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit',hour12:false}))+'</time>':'')+'</span>':'';
  const estimated=meal.hasEarlierMealUses?'<span class="meal-time">已计前餐用料</span>':meal.ok&&meal.projected?'<span class="meal-time">含预计食材</span>':'';
  const reserved=meal.ok&&!meal.cooked&&meal.currentPlanId?'<span class="meal-time">使用预留 ×1</span>':'';
  const heading=header('<h2>'+title+'</h2>'+timing+reserved+estimated)+
    '<div class="meal-dish">'+image(meal.recipe.image,'','')+'<strong>'+e(meal.recipe.name)+'</strong>'+
    '<span aria-label="使用锅位">'+meal.usedQuantity+' / '+meal.capacity.total+'</span></div>';
  const metrics='<div class="metrics meal-metrics"><div class="metric"><strong>'+fmt(meal.strength)+'</strong><span>'+'预计收益'+(!meal.cooked?help('追加食材基础能量 '+fmt(meal.extraEnergy)+'。','追加食材收益'):'')+'</span></div><div class="metric"><strong>'+meal.usedQuantity+' / '+meal.capacity.total+'</strong><span>使用容量</span></div>'+level+'</div>';
  if(!meal.ok&&!meal.cooked){
    const elapsed=previousMeal?0:inventoryHours(state,now);
    const needed={...meal.used};
    for(const use of earlierMealUses(state,slot))for(const id of Object.keys(needed))needed[id]+=use.used[id]||0;
    const wait=waitForIngredients(needed,state.inventory,currentForecast(catalog,state),elapsed);
    return heading+notice(meal.issues,true)+(!previousMeal&&!wait.ready?'<p class="metadata">'+(wait.hours==null?'队伍无法补齐缺料':'预计还需 '+wait.hours+' 小时备齐')+'</p>':'');
  }
  const rows=ingredients().filter(x=>(meal.used[x.id]||0)>0);
  const depleted=new Set(meal.cooked?[]:exhaustedExtras(meal).map(([id])=>id));
  const amounts=rows.map(({id})=>{
    const warn=depleted.has(id)?'<small class="depletion-note">'+(meal.projected?'预计用完':'追加后用完')+'</small>':'';
    const breakdown=meal.cooked?'':'<td>'+(meal.base[id]||0)+'</td><td>'+(meal.extra[id]||0)+'</td><td>'+meal.remaining[id]+'</td>';
    return '<tr><td>'+foodName(id)+warn+'</td><td><strong>'+meal.used[id]+'</strong></td>'+breakdown+'</tr>';
  }).join('');
  const table='<div class="table-wrap"><table><thead><tr><th>食材</th><th>总量</th>'+
    (meal.cooked?'':'<th>主料</th><th>追加</th><th>剩余</th>')+'</tr></thead><tbody>'+amounts+'</tbody></table></div>';
  const confirmMeal=meal.projected?'':laterMeal?'<span class="metadata">未到餐次</span>':button('confirm-meal','已按此做饭','primary');
  const actions=meal.cooked||!confirmMeal?'':'<div class="actions">'+confirmMeal+'</div>';
  return heading+'<div class="meal-items">'+table+'<details id="mealDetails"><summary>配餐明细</summary>'+metrics+'</details></div>'+actions;
}
function renderFood(){
  const now=new Date();
  renderedFoodSlot=mealWindow(now).key;
  syncMeal(now);
  foodDraft.type=state.dishType;
  if(foodDraft.mealRecipe!=='auto'&&getRecipe(catalog,foodDraft.mealRecipe)?.type!==state.dishType)foodDraft.mealRecipe='auto';
  const plan=state.mealPlanning;
  recommendedRecipeId=plan?.status==='planned'&&plan.selectionMode==='auto'?plan.recipeId:null;
  const expanded=[...document.querySelectorAll('.meal-layout details[open][id]')].map(el=>el.id);
  $('content').innerHTML=gameViews.food(mealView(now),preparationTiming(state,foodDraft,now),now);
  for(const id of expanded)if($(id))$(id).open=true;
  $('mealResult').classList.toggle('has-meal',Boolean(meal));
  syncSegment('.meal-timing');
  refreshTimeHint(now);
  formDraft.remember();
}
function refreshFoodClock(){
  if(page==='food'&&!busy&&!actionPending&&canRefreshView()&&renderedFoodSlot!==mealWindow().key)formDraft.preserve(renderFood);
}
function syncMeal(now=new Date()){
  meal=materializeSingleMeal(catalog,state,state.mealPlanning,now);
  if(foodDraftPending&&foodDraft.forecastAt&&(foodDraft.forecastAt<previousMealWindow(now).key||completedMealSlots(state).has(mealWindow(foodDraft.forecastAt).key))){
    foodDraftPending=false;
  }
  const plan=state.mealPlanning;
  if(!foodDraftPending&&plan?.kind==='single'){
    Object.assign(foodDraft,{type:state.dishType,mealRecipe:plan.status==='cooked'?'auto':plan.currentPlanId?plan.recipeId:mealRecipeChoice(plan),
      currentPlanId:plan.status==='planned'?plan.currentPlanId:'',recipeLevel:state.settings.recipeLevels[plan.recipeId]||1,
      avoidOtherRecipes:plan.avoidOtherRecipes,...savedPreparation(plan,now)});
  }
  if(!state.plans.some(p=>p.id===foodDraft.currentPlanId))foodDraft.currentPlanId='';
}
function editMealDraft(values){
  Object.assign(foodDraft,values);
  foodDraftPending=true;
}
function editMealTime(forecastAt=null){
  const next=preparationTiming(state,{forecastAt});
  const changingSlot=foodDraft.currentPlanId&&localMealSlot(state.mealPlanning)!==mealWindow(next.at).key;
  if(changingSlot||!foodDraftPending&&state.mealPlanning?.status==='cooked')Object.assign(foodDraft,{mealRecipe:'auto',currentPlanId:''});
  editMealDraft({hours:null,forecastAt});
}
function refreshCookingTime(field,now){
  const timing=preparationTiming(state,foodDraft,now);
  const forecast=gameViews.foodTiming(timing,now),date=$('cookingTimeDate');
  if(field.value!==forecast.clock)field.value=forecast.clock;
  field.defaultValue=forecast.clock;
  date.textContent=forecast.date;
  document.querySelector('.cooking-time .help-popup').textContent=helpText(forecast.help);
  for(const choice of document.querySelectorAll('.meal-timing button')){
    choice.setAttribute('aria-pressed',String(choice.dataset.action==='prepare-'+forecast.slot+'-meal'));
  }
  syncSegment('.meal-timing',true);
  $('potSunday').hidden=!mealWindow(timing.at).sunday;
  $('planMeal').textContent='规划'+forecast.mealLabel;
  document.querySelector('[data-choice-field="mealRecipe"]').outerHTML=gameViews.foodMealRecipe(forecast.mealLabel);
  $('capacityTotal').textContent=forecast.capacity;
  $('readyReservations').innerHTML=gameViews.readyReservations();
  document.querySelector('#supplyDetails .team-supply').outerHTML=forecast.supply;
  refreshTimeHint(now);
  formDraft.remember();
}
let timeWorker=null;
function refreshTimeHint(now=new Date()){
  timeWorker?.terminate();timeWorker=null;
  const el=$('mealTimeHint');
  if(!el)return;
  const timing=preparationTiming(state,foodDraft,now);
  const show=html=>{
    el.innerHTML=html;
    el.setAttribute('aria-busy','false');
  };
  const message=text=>show('<small>'+e(text)+'</small>');
  if(timing.previousMeal)return message('上一餐仅用现有库存');
  el.setAttribute('aria-busy','true');
  el.innerHTML='<div class="hint-placeholder" aria-hidden="true"><i class="skeleton"></i><i class="skeleton"></i></div>';
  let worker;
  try{worker=timeWorker=new Worker(new URL('planning-worker.js',import.meta.url),{type:'module'});}
  catch{return message('暂时无法估算');}
  const close=()=>{worker.terminate();if(worker===timeWorker)timeWorker=null;};
  const failed=()=>{
    if(timeWorker===worker&&el.isConnected)message('暂时无法估算');
    close();
  };
  worker.onmessageerror=worker.onerror=failed;
  worker.onmessage=({data})=>{
    if(timeWorker!==worker||!el.isConnected){close();return;}
    close();
    const hint=data.result;
    if(!hint)return message(data.error?'暂时无法估算':'暂无可推荐的料理');
    const format=at=>at<=+now?'现在':(new Date(at).toDateString()!==now.toDateString()?'明天 ':'')+new Date(at).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit',hour12:false});
    const same=hint.at!=null&&Math.floor(hint.at/60000)===Math.floor(+timing.at/60000);
    const full=!hint.manual&&hint.usedQuantity===hint.capacity;
    const title=hint.at==null?hint.reason:hint.at<=+now?(full?'建议现在做':'现在可做'):(hint.manual?'最早可做 ':'建议 ')+format(hint.at);
    const recipe=getRecipe(catalog,hint.recipeId);
    const portion=hint.manual?'':full?'预计满锅':'预计 '+hint.usedQuantity+'/'+hint.capacity+' 份';
    const dish=hint.manual?'':'<span class="hint-dish">'+image(recipe.image,'','')+e(recipe.name)+'</span>';
    const item=hint.item==='camp'?'好露营券':hint.item==='whistle'?'帮手哨子':'';
    const note=item?'<small>用'+item+' · 预计'+format(hint.itemAt)+'可做</small>':'';
    const use=hint.at!=null&&!same?button('apply-time','采用','tool-action','data-at="'+hint.at+'"'):'';
    show('<div class="hint-copy"><div class="hint-summary"><strong>'+e(title)+'</strong><small>'+portion+'</small></div>'+dish+note+'</div>'+use);
  };
  try{worker.postMessage({job:'time',catalog:catalog.data,state,options:{...foodDraft},now});}
  catch{failed();}
}
function runMealPlanner(options,now){
  return new Promise((resolve,reject)=>{
    const worker=new Worker(new URL('planning-worker.js',import.meta.url),{type:'module'});
    worker.onmessage=event=>{worker.terminate();event.data.error?reject(new Error(event.data.error)):resolve(event.data.result);};
    worker.onerror=()=>{worker.terminate();reject(new Error('配餐失败，请重试'));};worker.postMessage({catalog:catalog.data,state,options,now});
  });
}
async function recommendMeal(recipeId='auto',selectionMode,draft=foodDraft){
  const now=new Date();
  const request={hours:draft.hours,forecastAt:draft.forecastAt};
  const optionsAt=(s,at)=>{
    if(draft.currentPlanId&&!s.plans.some(p=>p.id===draft.currentPlanId&&(recipeId==='auto'||recipeId===p.recipeId)))throw new Error('这份预留已更新，请重新选择');
    return {recipeId,selectionMode,currentPlanId:draft.currentPlanId||null,avoidOtherRecipes:draft.avoidOtherRecipes,suggested:draft.suggested,
      ...planningPreparation(catalog,s,request,at)};
  };
  const inputs=s=>JSON.stringify([s.inventory,inventoryTime(s),s.settings,s.plans,s.minimum,s.dishType,s.currentTeam,s.profiles,s.islandId,s.favorites,s.week,s.mealPlanning,s.plannedMealUses,[...completedMealSlots(s)]]);
  const before=inputs(state),options=optionsAt(state,now);
  const result=await runMealPlanner(options,now);
  await mutate(s=>{
    if(before===inputs(s))replaceSingleMeal(catalog,s,result,options,now);
    else{
      const updatedAt=new Date(),updatedOptions=optionsAt(s,updatedAt);
      replaceSingleMeal(catalog,s,selectSingleMeal(catalog,s,updatedOptions,updatedAt),updatedOptions,updatedAt);
    }
  });
  if(draft===foodDraft)foodDraftPending=false;
  syncMeal();
}
async function ensureFoodMeal(){
  if(foodDraftPending||state.mealPlanning||!Object.values(state.inventory).some(n=>n>0))return;
  Object.assign(foodDraft,{mealRecipe:'auto',currentPlanId:'',hours:null,forecastAt:null});
  await mutate(s=>{
    if(s.mealPlanning)return false;
    const now=new Date(),options={recipeId:'auto',avoidOtherRecipes:foodDraft.avoidOtherRecipes,suggested:true,...planningPreparation(catalog,s,foodDraft,now)};
    replaceSingleMeal(catalog,s,selectSingleMeal(catalog,s,options,now),options,now);
  });syncMeal();
}
async function inventoryUpdated(){
  if(!foodDraftPending&&needsNewMeal(state)){
    Object.assign(foodDraft,{currentPlanId:'',hours:null,forecastAt:null});
    await recommendMeal('auto',undefined,{...foodDraft,suggested:true});
  }else syncMeal();
}
async function restoreSavedPlanning(){
  const plan=state.mealPlanning;
  if(plan&&plan.kind!=='single'){
    Object.assign(foodDraft,{currentPlanId:plan.currentPlanId||'',avoidOtherRecipes:plan.avoidOtherRecipes,hours:0,forecastAt:null});
    await recommendMeal(plan.recipeId);
  }
  syncMeal();if(page==='food'){await ensureFoodMeal();renderFood();}
}
const teamActivityFor=s=>activeTeamRules(eventCalendar?.feed,s.islandId);
const teamForecastSettings=(s,activity=teamActivityFor(s))=>teamEventSettings(forecastSettings(s),activity,!weekNeedsUpdate(s));
const currentTeamDish=(s,settings)=>settings.teamEventEffects.field?.dishType||s.dishType;
function updateTeamDish(settings=teamForecastSettings(state)){
  teamType=currentTeamDish(state,settings);
  if(teamTarget&&teamType!=='all'&&catalog.recipes.get(teamTarget)?.type!==teamType)teamTarget='';
}
function teamRecommendationKey(s,settings=teamForecastSettings(s)){
  const {favorites,expert,areaBonus,basePot,goodCamp,goPlusEnabled,goPlusLevel,energyMultiplier,collectionHours,recipeLevels,teamEventEffects}=settings;
  return JSON.stringify([s.dishType,s.currentTeam,s.profiles,favorites,expert,areaBonus,basePot,goodCamp,
    goPlusEnabled,goPlusEnabled?goPlusLevel:null,energyMultiplier,collectionHours,recipeLevels,teamEventEffects]);
}
function renderTeam(){
  teamActivity=teamActivityFor(state);
  const settings=teamForecastSettings(state,teamActivity);
  updateTeamDish(settings);
  if(teamResult&&teamResultKey!==teamRecommendationKey(state,settings))teamResult=null;
  const members=state.currentTeam.map(id=>state.profiles.find(p=>p.id===id)).filter(Boolean);
  currentTeamReport=members.length||settings.goPlusEnabled?evaluateTeam(catalog,members,settings,teamType,teamTarget||null):null;
  $('content').innerHTML=gameViews.team(teamView());formDraft.remember();
}
function refreshTeamActivity(){
  if(page==='team'&&!document.querySelector('#content dialog[open]')&&JSON.stringify(teamActivityFor(state))!==JSON.stringify(teamActivity))renderTeam();
}
function teamView(){
  return teamWorker?gameViews.teamLoading():gameViews.teamResults(teamResult,teamChoice,
    document.querySelector('.team-breakdown')?.open??!mobileLayout());
}
function renderBox(){
  refreshGrowth();
  $('content').innerHTML=gameViews.box();
  filterGrid($('boxSearch'));
  formDraft.remember();
}
function renderShared(){
  $('weekSummary').innerHTML=weekViews.summary();$('weekPanels').innerHTML=weekViews.dialogs();
  updateWeekReminder();
}
function updateWeekReminder(){
  const reminder=$('weekReminder'),pending=weekNeedsUpdate(state);
  if(reminder.hidden===pending){reminder.hidden=!pending;$('weekSummary').innerHTML=weekViews.summary();}
}
const mobileLayout=()=>matchMedia('(max-width:760px)').matches;
function revealTool(node,force=false) {
  if(!node)return;
  const sticky=mobileLayout()?document.querySelector('.workspace-bar').offsetHeight:0;
  const top=node.getBoundingClientRect().top;
  if(force||top<sticky||top>innerHeight*.55){
    window.scrollBy({top:top-sticky-8,behavior:'instant'});
  }
}
function animateReveal(node){
  if(node&&!matchMedia('(prefers-reduced-motion: reduce)').matches)node.animate([{opacity:.65,transform:'translateY(4px)'},{opacity:1,transform:'translateY(0)'}],{duration:160,easing:'ease-out'});
}
const segmentPositions=new Map();
function syncSegment(selector,slide=false){
  const root=document.querySelector(selector),active=root?.querySelector('button[aria-selected="true"],button[aria-pressed="true"]');
  if(!active||!root.getClientRects().length)return;
  let indicator=root.querySelector('.segment-indicator'),from=segmentPositions.get(selector);
  const previous=from,existed=Boolean(indicator);
  if(indicator){
    const a=indicator.getBoundingClientRect(),b=root.getBoundingClientRect();
    from={x:a.left-b.left-root.clientLeft,y:a.top-b.top-root.clientTop,width:a.width,height:a.height};
  }else{
    indicator=document.createElement('span');indicator.className='segment-indicator';indicator.setAttribute('aria-hidden','true');root.append(indicator);
  }
  root.classList.add('has-segment-indicator');
  const to={x:active.offsetLeft,y:selector==='.tabs'?(root.clientHeight-active.offsetHeight)/2:active.offsetTop,width:active.offsetWidth,height:active.offsetHeight};
  if(!slide&&existed&&previous&&Object.keys(to).every(key=>to[key]===previous[key]))return;
  indicator.getAnimations().forEach(animation=>animation.cancel());
  const frame=p=>({transform:'translate('+p.x+'px,'+p.y+'px)',width:p.width+'px',height:p.height+'px'});
  Object.assign(indicator.style,frame(to));
  if(slide&&from&&!matchMedia('(prefers-reduced-motion: reduce)').matches)indicator.animate([frame(from),frame(to)],{duration:200,easing:'cubic-bezier(.2,.8,.2,1)'});
  segmentPositions.set(selector,to);
}
function render(slide=false) {
  if(page!=='food'){timeWorker?.terminate();timeWorker=null;}
  document.querySelector('.workspace-bar').hidden=page==='islands';
  const activeTab=page==='judge'?'box':page;
  document.querySelectorAll('.tabs [role=tab][data-page]').forEach(x=>x.setAttribute('aria-selected',String(x.dataset.page===activeTab)));
  $('content').dataset.page=page;
  renderShared();
  ({judge:renderJudge,training:renderTraining,food:renderFood,team:renderTeam,box:renderBox,islands:()=>{$('content').innerHTML=weekViews.page();}}[page])();
  syncSegment('.tabs',slide);
  formDraft.remember();
}
function showPage(path,{restore=false,replace=false,reveal=false}={}){
  if(restore&&path==='box/profile'){
    const saved=state.profiles.find(p=>p.id===navigation.selected());
    if(!saved){path='box';navigation.visit('box',{replace:true});}
    else if(draft.id!==saved.id||judged)loadPartner(saved,false);
  }
  if(restore&&path==='box/new'&&profileBaseline)resetPartner();
  if(restore&&path==='training'&&navigation.selected()){trainingId=navigation.selected();growthFilter='all';growthSelected=true;}
  const next=['box/new','box/profile'].includes(path)?'judge':path.split('/')[0],changed=page!==next;
  const partnerId=path==='box/profile'?draft.id:path==='training'?trainingId:null;
  if(!restore)navigation.visit(path,{replace,partnerId});
  page=next;
  $('archiveLogin').href=loginReturnUrl();
  if(page==='team')updateTeamDish();
  render(changed);
  if(path==='box/import'){
    const kind=val('captureKind');
    const resume=!!gallery.files.length&&kind.startsWith('pokemon');
    openCapture(resume?kind:'pokemon-batch',{keepFiles:resume});
  }
  if(reveal||(changed&&$('content').getBoundingClientRect().top<0))revealTool($('content'),true);
}
async function navigate(path,restore=false){
  if(page==='judge')draft=readProfile();
  for(const dialog of document.querySelectorAll('dialog[open]'))dialog.close();
  if(path==='food'){
    if(page!=='food'&&!foodDraftPending){foodDraft.hours=null;foodDraft.forecastAt=null;}
    foodDraft.type=state.dishType;
    if(foodDraft.mealRecipe!=='auto'&&getRecipe(catalog,foodDraft.mealRecipe)?.type!==foodDraft.type){
      foodDraft.mealRecipe='auto';foodDraft.recipeLevel=1;
    }
    await perform(()=>ensureFoodMeal());
  }
  if(restore&&navigation.current()!==path)return;
  showPage(path,{restore});if(!restore)status('');
}
function loadPartner(saved,assess){
  trainingId=saved.id;draft=structuredClone(saved);profileBaseline=structuredClone(saved);
  judged=assess;evalLevel=draft.level||30;
}
function resetPartner(){
  draft=catalog.profile({speciesId:'9',level:1,skillLevel:1});profileBaseline=null;judged=false;
}
function returnToBox(){
  if(history.state?.from==='box'||history.state?.from==='training')navigation.leave('box');
  else showPage('box',{replace:true,reveal:true});
}
function flushArchiveRender(){
  if(!remoteRenderPending||actionPending||busy||!canRefreshView())return;
  remoteRenderPending=false;
  if(page==='food'&&!state.mealPlanning&&Object.values(state.inventory).some(n=>n>0)){
    perform(async()=>{await ensureFoodMeal();formDraft.preserve(()=>{mergeDraftFromArchive();render();});}).catch(reportFailure);return;
  }
  formDraft.preserve(()=>{mergeDraftFromArchive();render();});
}
function mergeDraftFromArchive(){
  if(page==='judge')draft=readProfile();
  if(!draft?.id||!profileBaseline)return;
  const current=state.profiles.find(p=>p.id===draft.id);if(!current)return;
  draft=catalog.profile(mergeProfileEdits(profileBaseline,draft,current));profileBaseline=structuredClone(current);
}
function acceptArchive(next){
  if(next.revision<=state.revision)return false;
  if(teamRecommendationKey(next)!==teamRecommendationKey(state)){teamResult=null;teamWorker?.terminate();teamWorker=null;}
  state=next;locked=new Set([...locked].filter(id=>state.profiles.some(p=>p.id===id)));
  updateTeamDish();
  remoteRenderPending=true;flushArchiveRender();return true;
}
function refreshReserveCards(){
  $('reservePlanGrid').innerHTML=gameViews.reservePlanCards(countEdits('data-minimum'));
}
function refreshReservePlans(){
  syncMeal();refreshReserveCards();$('mealResult').innerHTML=mealView();
  $('readyReservations').innerHTML=gameViews.readyReservations();
  const count=state.plans.length+Object.values(state.minimum).filter(n=>n>0).length;
  $('reserveCount').textContent=count||'';
  refreshTimeHint();
  $('mealResult').classList.toggle('has-meal',Boolean(meal));
}
async function persist(operation){
  try{state=await operation(state.revision);}
  catch(error){
    if(store instanceof AccountStore){acceptArchive(store.load());throw error;}
    if(error.status!==409)throw error;
    state=store.load();
    try{state=await operation(state.revision);}catch(retry){syncMeal();if(page==='food')renderFood();throw retry;}
  }
  return state;
}
async function mutate(action){return persist(revision=>store.mutate(revision,action));}
function readCounts(attribute) {
  return Object.fromEntries([...document.querySelectorAll('['+attribute+']')].map(x=>{
    if(x.value==='')throw new Error('请填写数量，没有就填 0');
    return [x.getAttribute(attribute),Number(x.value)];
  }));
}
function countEdits(attribute){
  const counts=readCounts(attribute);
  return Object.fromEntries([...document.querySelectorAll('['+attribute+']')].filter(field=>formDraft.edited(field.id)).map(field=>[field.getAttribute(attribute),counts[field.getAttribute(attribute)]]));
}
async function foodSettings() {
  const strategy=val('mealStrategy'),mealTargetId=val('mealTarget')||null;
  if(strategy==='target'&&!mealTargetId)throw new Error('请选择要练级的菜谱');
  const values={basePot:nullable('basePot'),actualPot:nullable('actualPot'),skillBonus:nullable('skillBonus')||0,eventPotBonus:nullable('eventPotBonus')||0};
  const settings=Object.fromEntries(Object.entries(values).filter(([id])=>formDraft.edited(id))),draftChanges={};
  if(formDraft.edited('mealStrategy'))settings.mealStrategy=strategy;
  if(formDraft.edited('mealTarget'))settings.mealTargetId=mealTargetId;
  if(['basePot','skillBonus','eventPotBonus'].some(id=>formDraft.edited(id)))settings.actualPot=values.actualPot;
  if(formDraft.edited('avoidRecipe'))draftChanges.avoidOtherRecipes=$('avoidRecipe').checked;
  if(Object.keys(settings).length)await mutate(s=>Object.assign(s.settings,settings));
  if(Object.keys(draftChanges).length)editMealDraft(draftChanges);
}
async function teamSettings() {
  const edits=Array.from({length:5},(_,i)=>i).filter(i=>formDraft.edited('member'+i)).map(i=>[i,val('member'+i)||'']);
  locked=new Set([...document.querySelectorAll('[data-locked]:checked')].map(x=>x.dataset.locked));
  if(!edits.length)return;
  await mutate(s=>{
    const slots=Array.from({length:5},(_,i)=>s.currentTeam[i]||'');for(const [i,id]of edits)slots[i]=id;
    s.currentTeam=slots.filter(Boolean);rememberIsland(s);
  });
}
async function action(name,target) {
  if(name==='save-week'){
    const id=val('weekIslandId'),type=val('weekDishType'),bonus=nullable('weekAreaBonus'),favorites=readWeekBerries(),expertBonus=val('weekExpertBonus')||'berry',goodCamp=$('weekGoodCamp').checked;
    const typeChanged=state.dishType!==type;
    await mutate(s=>{switchIsland(s,id);s.settings.areaBonus=bonus;if(s.settings.goodCamp!==goodCamp)s.settings.actualPot=null;s.settings.goodCamp=goodCamp;s.dishType=type;s.favorites=favorites;s.week={key:weekKey(),expertBonus};rememberIsland(s);});
    if(typeChanged)Object.assign(foodDraft,{type,mealRecipe:'auto',recipeLevel:1,currentPlanId:''});
    teamType=state.dishType;teamTarget='';meal=null;teamResult=null;if(page==='food')await ensureFoodMeal();render();status('本周设置已保存');
  }
  else if(name==='save-islands'){
    const values=[...document.querySelectorAll('[data-island-bonus]')].map(el=>[el.dataset.islandBonus,Number(el.value)]);
    await mutate(s=>{for(const [id,areaBonus]of values){const island=islandById(id);s.islands[id]={areaBonus,favorites:island.random?s.islands[id]?.favorites||[]:[...island.berries],currentTeam:s.islands[id]?.currentTeam||[]};if(id===s.islandId)s.settings.areaBonus=areaBonus;}rememberIsland(s);});
    meal=null;teamResult=null;render();status('各岛营地加成已保存');
  }
  else if(name==='choose-island'){picturePicker.refresh('weekIslandId',target.dataset.id);updateWeekFields(target.dataset.id);openGameDialog('weekDialog',true);}
  else if(name==='judge'){draft=readProfile();judged=true;evalLevel=nullable('level')||30;renderJudge();revealTool($('content'),true);animateReveal($('gradePanel'));}
  else if(name==='revise-profile'){revealTool(document.querySelector('.partner-sheet'),true);}
  else if(name==='eval'){
    if(page==='training')renderPartnerGrade(trainingPartner(),Number(target.dataset.level));
    else{draft=readProfile();judged=true;evalLevel=Number(target.dataset.level);renderJudge(true);}
    document.querySelector('.grade-list [aria-pressed=true]')?.focus({preventScroll:true});
  }
  else if(name==='leave-islands')navigation.leave('box');
  else if(name==='return-box')returnToBox();
  else if(name==='new-profile'){resetPartner();showPage('box/new',{reveal:true});}
  else if(name==='example'){
    draft=catalog.profile(await fetch('data/example.json').then(r=>r.json()));profileBaseline=null;judged=true;evalLevel=draft.level;showPage('box/new');status('已载入水箭龟样例');
  }
  else if(name==='save-profile'){
    draft=readProfile();await persist(revision=>store.saveProfile(revision,draft,profileBaseline));
    loadPartner(state.profiles.find(x=>x.id===draft.id)||state.profiles.at(-1),true);
    returnToBox();status(store instanceof AccountStore?'已保存到账号盒子':'已保存到本机盒子');
  }
  else if(name==='view-profile'){
    const saved=state.profiles.find(x=>x.id===target.dataset.id);if(!saved)return;
    $('partnerInfo')?.remove();
    $('content').insertAdjacentHTML('beforeend',gameViews.partnerInfo(saved,page==='box'));
    openGameDialog('partnerInfo',true);
  }
  else if(name==='edit-profile'){
    const saved=state.profiles.find(x=>x.id===target.dataset.id);if(!saved)return;
    $('partnerInfo')?.close();
    if(page==='training')navigation.select(saved.id);
    loadPartner(saved,false);showPage('box/profile',{reveal:true});
  }
  else if(name==='manage-profile'){
    const profile=state.profiles.find(p=>p.id===target.dataset.id);
    if(!profile)return;
    $('managedPartner').innerHTML=monImage(profile,'')+'<strong>'+e(profileName(profile))+'</strong><small>Lv.'+(profile.level||'?')+'</small>'+
      '<button type="button" data-page="training" data-id="'+e(profile.id)+'">培养优化</button>';
    $('removePartner').dataset.id=profile.id;openGameDialog('partnerMenu',true);
  }
  else if(name==='remove-profile'){
    const profile=state.profiles.find(p=>p.id===target.dataset.id);
    if(!profile||!confirm('从盒子移出「'+profileName(profile)+'」？仅移出眠岛存档。'))return;
    const id=target.dataset.id;await mutate(s=>{s.profiles=s.profiles.filter(x=>x.id!==id);s.currentTeam=s.currentTeam.filter(x=>x!==id);});locked.delete(id);teamResult=null;render();
  }
  else if(name==='clear-box-filters'){
    for(const input of $('boxFilterForm').querySelectorAll('input:checked'))input.checked=false;
    $('boxMinScore').value='';
  }
  else if(name==='save-threshold'){await mutate(s=>s.settings.threshold=nullable('threshold'));render();status('留用线已保存');}
  else if(name==='save-inventory'){
    const items=Object.entries(countEdits('data-inventory')).map(([id,quantity])=>({id,quantity}));
    await persist(revision=>store.applyInventory(revision,items));
    await inventoryUpdated();renderFood();status('背包已更新');
  }
  else if(name==='save-minimum'){const minimum=countEdits('data-minimum');await mutate(s=>Object.assign(s.minimum,minimum));await ensureFoodMeal();renderFood();status('自选预留已保存');}
  else if(name==='use-plan'){
    const plan=state.plans.find(p=>p.id===target.dataset.id);
    if(!plan)throw new Error('这份预留已更新，请重新选择');
    const minimum=$('reserveDialog').open?countEdits('data-minimum'):{};
    if(Object.keys(minimum).length)await mutate(s=>Object.assign(s.minimum,minimum));
    await recommendMeal(plan.recipeId,'manual',{...foodDraft,currentPlanId:plan.id});
    foodDraftPending=false;
    if($('reserveDialog').open)$('reserveDialog').close();
    renderFood();revealTool($('mealResult'),true);
  }
  else if(name==='add-plan'){
    const recipeId=val('reserveRecipe'),servings=nullable('reserveServings');
    await mutate(s=>s.plans.push({id:crypto.randomUUID(),recipeId,servings}));await ensureFoodMeal();$('reservePlanDialog').close();refreshReservePlans();
  }
  else if(name==='remove-plan'){await mutate(s=>s.plans=s.plans.filter(x=>x.id!==target.dataset.id));await ensureFoodMeal();refreshReservePlans();}
  else if(name==='clear-reserves'){
    await mutate(s=>{s.minimum={};s.plans=[];});await ensureFoodMeal();document.querySelectorAll('[data-minimum]').forEach(field=>field.value='0');
    for(const saved of dialogSnapshots.get($('reserveDialog'))||[])if(saved.el.matches('[data-minimum]'))saved.value='0';
    refreshReservePlans();
  }
  else if(['cook-now','prepare-previous-meal','prepare-current-meal','prepare-next-meal'].includes(name)){
    const now=new Date();
    if(name==='cook-now'&&completedMealSlots(state).has(mealWindow(now).key)){renderFood();return;}
    if(name==='prepare-previous-meal'){
      const previous=previousMealTime(state,now);
      if(!previous)throw new Error('上一餐已确认');
      editMealTime(previous);
    }else editMealTime(name==='prepare-next-meal'?nextMealPreparation(now,state.settings.mealHours,completedMealSlots(state),state).at:null);
    refreshCookingTime($('cookingTime'),now);
  }
  else if(name==='apply-time'){
    const now=new Date(),at=Number(target.dataset.at);
    if(mealWindow(at).key!==mealWindow(preparationTiming(state,foodDraft,now).at).key){
      renderFood();return;
    }
    editMealTime(new Date(Math.max(at,+now)).toISOString());
    refreshCookingTime($('cookingTime'),now);
  }
  else if(name==='plan-meal'){
    const recipeId=state.mealPlanning?.status==='cooked'&&!foodDraftPending?'auto':foodDraft.mealRecipe;
    const label=target.textContent;
    target.innerHTML=loadingDots+'正在规划';
    try{await recommendMeal(recipeId);renderFood();revealTool($('mealResult'));}
    finally{if(target.isConnected)target.textContent=label;}
  }
  else if(name==='save-recipe-levels'){
    const levels=[...document.querySelectorAll('#recipeLevelsGrid [data-recipe-level]')].filter(field=>formDraft.edited(field.id)).map(field=>{
      const level=Number(field.value);if(!Number.isInteger(level)||level<1||level>70)throw new Error('菜谱等级应为 1–70 的整数');
      return [field.dataset.recipeLevel,level];
    });
    await mutate(s=>{for(const [id,level]of levels){if(level===1)delete s.settings.recipeLevels[id];else s.settings.recipeLevels[id]=level;}});
    renderFood();status('菜谱等级已保存');
  }
  else if(name==='confirm-meal'){
    const selected=meal,slot=localMealSlot(state.mealPlanning);
    await persist(revision=>store.confirmMeal(revision,selected));
    if(!foodDraft.forecastAt&&slot===mealWindow().key)foodDraftPending=false;
    const remaining=state.plans.find(p=>p.id===selected.currentPlanId);
    renderFood();status(!selected.currentPlanId?'已记录这餐':remaining?'已做一份，预留还剩 '+remaining.servings+' 份':'已完成这份预留');
  }
  else if(name==='save-team'){await teamSettings();teamResult=null;renderTeam();status('队伍与本周设置已保存');}
  else if(name==='save-team-conditions'){await teamSettings();teamResult=null;renderTeam();status('本周条件已保存');}
  else if(name==='save-food-conditions'){await foodSettings();await ensureFoodMeal();renderFood();status('本餐条件已保存');}
  else if(name==='apply-team-plus'){
    const enabled=$('goPlusEnabled').checked;
    const level=enabled?nullable('goPlusLevel'):state.settings.goPlusLevel;
    if(!Number.isInteger(level)||level<1||level>20)throw new Error('友好度请填写 1 到 20 的整数');
    if(enabled===state.settings.goPlusEnabled&&level===state.settings.goPlusLevel){
      $('teamPlus').close();return;
    }
    teamWorker?.terminate();teamWorker=null;
    await mutate(s=>{s.settings.goPlusEnabled=enabled;s.settings.goPlusLevel=level;});
    teamResult=null;renderTeam();
    document.querySelector('[data-dialog="teamPlus"]')?.focus({preventScroll:true});
  }
  else if(name==='recommend'){
    const targetId=val('targetRecipe')||null;await teamSettings();
    if(eventCalendar?.loading&&!eventCalendar.feed.status)await eventCalendar.loading;
    if(teamWorker)teamWorker.terminate();
    const worker=new Worker(new URL('team-worker.js',import.meta.url),{type:'module'});teamWorker=worker;
    const settings=teamForecastSettings(state),key=teamRecommendationKey(state,settings);
    const type=currentTeamDish(state,settings);
    if(targetId&&type!=='all'&&catalog.recipes.get(targetId)?.type!==type){
      worker.terminate();teamWorker=null;renderTeam();status('活动料理已切换，请重新选择目标料理');return;
    }
    $('teamResults').innerHTML=gameViews.teamLoading();animateReveal($('teamResults'));
    worker.onmessage=event=>{
      worker.terminate();if(teamWorker!==worker)return;teamWorker=null;
      if(event.data.error){status(event.data.error,true);if($('teamResults'))$('teamResults').innerHTML=teamView();return;}
      if(key!==teamRecommendationKey(state)){teamResult=null;status('组队条件已变化，请重新推荐',true);if(page==='team')renderTeam();return;}
      teamChoice=0;teamResult=event.data.result;teamResultKey=key;
      if($('teamResults')){
        $('teamResults').innerHTML=teamView();
        const rerun=$('rerunTeam')?.querySelector('button');
        if(rerun)rerun.textContent=teamResult.teams.length?'重新推荐':'推荐队伍';
        revealTool($('teamResults'));animateReveal($('teamResults'));
      }
    };
    worker.onerror=()=>{worker.terminate();if(teamWorker===worker){teamWorker=null;status('队伍计算失败，请重试',true);if($('teamResults'))$('teamResults').innerHTML=teamView();}};
    worker.postMessage({catalog:catalog.data,args:{profiles:state.profiles,currentTeam:state.currentTeam,locked:[...locked],settings,type,targetId}});
  }
  else if(name==='use-recommended'){
    const result=teamResult?.teams[Number(target.dataset.index)],key=teamResultKey;
    if(!result)throw new Error('组队条件已变化，请重新推荐');
    await mutate(s=>{
      if(teamRecommendationKey(s)!==key)throw new Error('组队条件已变化，请重新推荐');
      s.currentTeam=result.ids;
    });
    teamResultKey=teamRecommendationKey(state);status('已设为当前队伍');renderTeam();
  }
}
function updateUnseenFoods(){
  const seen=new Set(recognition.items.map((_,i)=>val('recognizedFood'+i)));
  const cards=$('recognitionPreview').querySelectorAll('[data-unseen-food]');
  for(const card of cards)card.hidden=seen.has(card.dataset.unseenFood);
}
function recognitionView() {
  if(!recognition){$('recognitionPreview').innerHTML='';return;}
  if(recognition.kind==='pokemon-batch'){
    renderPokemonBatch($('recognitionPreview'),{rows:recognition.items,catalog,photos:gallery.urls,e,monImage,select,input,number,checkbox,notice,
      onSource:gallery.select,onView:gallery.open,onRegroup:regroupCapture,onApply:applyPokemonBatch,onDiscard:discardRecognition,onError:reportFailure});
    gallery.select(gallery.index);
    return;
  }
  {
    const recipes=recognition.kind==='recipes',kind=recipes?'菜谱':'食材',field=recipes?'recognizedRecipe':'recognizedFood',records=recipes?catalog.recipes:catalog.ingredients;
    const reviewItems=[...recognition.items];
    if(!recipes)for(const food of records.values())reviewItems.push({id:food.id,rawName:food.name,quantity:0,unseen:true});
    const priority=x=>x.conflict||x.inferred||!x.id||x.quantity==null?0:x.quantity!==(state.inventory[x.id]||0)?1:2;
    const ordered=reviewItems.map((x,i)=>({x,i}));
    if(!recipes)ordered.sort((a,b)=>priority(a.x)-priority(b.x));
    const cards=ordered.map(({x,i})=>{
      const food=records.get(x.id),value=recipes?x.level:x.quantity;
      const identity=x.unseen?'<input type="hidden" id="'+field+i+'" value="'+e(x.id)+'">':select(field+i,'更改'+kind,[blank,...records.values()],x.id||'',{hidden:true});
      const editAction=x.unseen?'data-edit-quantity':'data-picker="'+field+i+'"';
      const editLabel=x.unseen?'修改'+x.rawName+'数量':'更改第 '+(i+1)+' 条'+kind;
      const editButton='<button type="button" class="icon-button quiet" '+editAction+' aria-label="'+e(editLabel)+'" title="'+e(editLabel)+'"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m16 3 5 5L9 20l-6 1 1-6Z M13 6l5 5"/></svg></button>';
      return '<article class="recognition-card'+(x.conflict||x.inferred||!x.id||value==null?' needs-review':'')+'" data-recognition-index="'+i+'"'+(x.unseen?' data-unseen-food="'+e(x.id)+'"':'')+'>'+identity+
        '<label class="recognition-selection"><input type="checkbox" data-recognized-include="'+i+'" checked aria-label="导入第 '+(i+1)+' 条：'+e(x.rawName)+'"><span class="recognition-ingredient">'+(food?image(food.image,'',''):'<span class="recognition-placeholder">?</span>')+'<strong>'+e(food?.name||x.rawName)+'</strong></span></label>'+
        (x.conflict||!x.id?'<p class="recognition-warning">'+e(x.rawName)+(x.conflict?' · 冲突':' · 待确认')+'</p>':'')+
        '<div class="recognition-edit-row"><label class="recognition-quantity'+(recipes?' recipe-import-level':'')+'"><span>'+(recipes?'Lv.':x.inferred?'推算':'数量')+'</span><input '+(recipes?'data-recognized-level':'data-recognized-quantity')+'="'+i+'" type="number" inputmode="numeric" min="'+(recipes?1:0)+'" max="'+(recipes?70:9999)+'" value="'+e(value)+'" aria-label="第 '+(i+1)+' 条 '+e(x.rawName)+(recipes?'等级':x.inferred?'推算数量':'数量')+'"></label>'+editButton+'</div></article>';
    }).join('');
    const importHint=recipes?'仅更新勾选的菜谱等级。':'未拍到的食材默认清零，取消勾选可保留库存。';
    $('recognitionPreview').innerHTML=notice(recognition.warnings)+'<p class="muted metadata">'+importHint+'</p><div class="recognition-grid">'+cards+'</div><div class="actions"><button id="applyRecognition" class="primary">'+(recipes?'导入所选':'覆盖背包')+'</button><button id="discardRecognition">取消本次导入</button></div>';
    if(!recipes)updateUnseenFoods();
    $('applyRecognition').onclick=async()=>{
      try {
        const rows=[...$('recognitionPreview').querySelectorAll('.recognition-card:not([hidden])')].map(card=>({
          include:card.querySelector('[data-recognized-include]').checked,
          id:val(field+card.dataset.recognitionIndex),
          [recipes?'level':'quantity']:card.querySelector(recipes?'[data-recognized-level]':'[data-recognized-quantity]').value
        }));
        const {items,keepIds}=recipes?{items:confirmedRecipeLevels(catalog,rows)}:bagSnapshot(catalog,rows);
        if(!recipes&&!items.length){
          finishCapture();status('已保留原库存');return;
        }
        await perform(async()=>{
          await persist(revision=>recipes?store.applyRecipeLevels(revision,items,recognitionId):store.applyInventory(revision,items,recognitionId,{replace:true,keepIds}));
          if(!recipes)await inventoryUpdated();else await ensureFoodMeal();showPage('food');finishCapture();status(recipes?'菜谱等级已导入':'背包已更新');
        });
      }catch(error){reportFailure(error);}
    };
    $('discardRecognition').onclick=discardRecognition;
  }
}
function discardRecognition(){recognition=null;recognitionView();updateRecognizeButton();}
function finishCapture(){
  if(sharedBatchId)clearSharedCapture();
  gallery.set([]);discardRecognition();$('captureDialog').close();
}
function applyPokemonBatch(profiles){
  return perform(async()=>{
    await persist(revision=>store.applyPokemonBatch(revision,profiles,recognitionId));
    teamWorker?.terminate();teamWorker=null;teamResult=null;
    if(page==='box')renderBox();else showPage('box');
    finishCapture();
    status('已导入 '+profiles.length+' 只宝可梦');
  }).catch(reportFailure);
}
const captureLimits=kind=>['auto','pokemon-batch'].includes(kind)?SHARE_LIMITS:CAPTURE_LIMITS;
function updateCaptureHelp(){
  const kind=val('captureKind'),limits=captureLimits(kind);
  const detail={inventory:'可上传多张背包截图。',recipes:'上传菜谱列表或详情，需包含菜名和等级。',pokemon:'同一只伙伴可用多张截图。','pokemon-batch':'同一只伙伴的截图尽量放在一起，校对时可重新分组。',auto:'分享背包、菜谱或宝可梦详情截图。'}[kind];
  $('captureHelp').innerHTML='<span>最多 '+limits.images+' 张 · PNG / JPEG</span>'+help(detail+' 单张最多 5 MiB，合计最多 '+limits.totalBytes/1048576+' MiB。','截图要求');
}
function updateRecognizeButton(){
  const batch=recognition?.kind==='pokemon-batch',control=$('recognize');
  control.hidden=batch&&!recognition.items.some(row=>!row.profile);
  control.disabled=!aiStatus.canRecognize||!gallery.files.length||busy;
  gallery.setBusy(busy);
  control.textContent=busy?'识别中…':batch?'重试待识别':recognition?'重新识别':'开始识别';
}
function captureProgress(message='',busyState=true){
  const progress=$('captureProgress');
  progress.classList.toggle('capture-progress-note',!busyState);
  $('captureProgressText').textContent=message;progress.hidden=!message;
}
const loginReturnUrl=()=>'/login?redirect_uri='+encodeURIComponent(location.pathname+location.search+location.hash);
function clearSharedCapture(){
  const id=sharedBatchId;sharedBatchId=null;$('shareCaptureKinds').hidden=true;
  const url=new URL(location.href);url.searchParams.delete('share');url.searchParams.delete('share_error');history.replaceState(history.state,'',url);
  $('archiveLogin').href=loginReturnUrl();const login=$('aiStatus').querySelector('a[href^="/login?"]');if(login)login.href=loginReturnUrl();
  if(id)dropSharedBatch(id).catch(()=>{});
}
function checkCaptureFiles(incoming,kind=val('captureKind')){
  validateCaptureFiles(incoming,captureLimits(kind));
  if(incoming.some(x=>!['image/png','image/jpeg'].includes(x.type)))throw new Error('请选择 PNG / JPEG 图片');
}
async function resumeSharedCapture(aiReady){
  const params=new URLSearchParams(location.search),id=params.get('share'),error=params.get('share_error');
  if(error){clearSharedCapture();status({images:'分享的图片格式、张数或大小不符合要求，请重新选择截图',size:'分享图片合计不能超过 50 MiB',storage:'手机暂存空间不足，请手动选择截图',receive:'分享接收失败，请打开眠岛后重新分享'}[error]||'分享接收失败，请重新分享',true);return;}
  if(!id)return;
  try{
    const batch=await readSharedBatch(id);
    if(!batch)throw new Error('找不到截图，请重新分享');
    const kind=SHARE_KINDS.includes(batch.kind)?batch.kind:'auto';
    checkCaptureFiles(batch.files,'auto');sharedBatchId=id;gallery.set(batch.files);discardRecognition();openCapture(kind,{keepFiles:true});
    $('archiveLogin').href=loginReturnUrl();
    await aiReady;
    if(sharedBatchId===id&&kind==='auto'&&val('captureKind')==='auto'&&aiStatus.canRecognize&&$('captureDialog').open)await runCapture();
  }catch(error){clearSharedCapture();status(error.message||'未能读取分享图片，请重新分享',true);}
}
function updateCaptureKind(kind){
  $('captureKind').value=kind;
  $('captureTitle').textContent={inventory:'更新食材背包',pokemon:'导入宝可梦',recipes:'导入菜谱等级','pokemon-batch':'导入宝可梦',auto:'从游戏截图导入'}[kind];
  $('shareCaptureKinds').hidden=!sharedBatchId;
  $('pokemonCaptureModes').hidden=!kind.startsWith('pokemon');
  const shareKind=kind==='pokemon'?'pokemon-batch':kind;
  document.querySelectorAll('[data-share-kind]').forEach(el=>el.setAttribute('aria-pressed',String(el.dataset.shareKind===shareKind)));
  document.querySelectorAll('[data-pokemon-mode]').forEach(el=>el.setAttribute('aria-pressed',String(el.dataset.pokemonMode===kind)));
  if(kind==='auto')$('shareCaptureKinds').querySelector('.segment-indicator')?.remove();
  $('manualInventory').hidden=kind!=='inventory';updateRecognizeButton();updateCaptureHelp();
  syncSegment('#shareCaptureKinds',true);syncSegment('#pokemonCaptureModes',true);
}
function openCapture(kind,{keepFiles=false}={}){
  if(busy||actionPending)return;
  if(page==='judge')draft=readProfile();
  const changed=val('captureKind')!==kind,preserve=keepFiles||Boolean(sharedBatchId&&gallery.files.length);
  if(!preserve&&(changed||!recognition)){
    recognition=null;gallery.set([]);recognitionView();
  }
  if(changed){discardRecognition();captureProgress();}
  document.querySelectorAll('dialog[open]:not(#captureDialog)').forEach(dialog=>dialog.close());
  updateCaptureKind(kind);openGameDialog('captureDialog');
  syncSegment('#shareCaptureKinds');syncSegment('#pokemonCaptureModes');
  if(sharedBatchId&&kind!=='auto')changeSharedKind(sharedBatchId,kind).catch(()=>{});
}
function showVisionStatus(label,href='',action=''){
  $('aiStatus').innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" aria-hidden="true"><path d="m12 3 2.4 6.6L21 12l-6.6 2.4L12 21l-2.4-6.6L3 12l6.6-2.4L12 3Z"/></svg><span>'+e(label)+'</span>'+(href?'<a href="'+e(href)+'">'+e(action)+chevronRightIcon+'</a>':'');
}
async function loadAiStatus() {
  showVisionStatus('正在检查截图识别');
  try {
    const response=await fetch('api/status',{credentials:'same-origin',cache:'no-store'});
    if(!response.ok)throw new Error();
    aiStatus=await response.json();
    $('settingsLink').hidden=!aiStatus.administrator;
    $('refreshCalendar').hidden=!aiStatus.administrator;
    if(aiStatus.canRecognize)showVisionStatus('可识别截图');
    else if(!aiStatus.authenticated)showVisionStatus('识别需登录',loginReturnUrl(),'登录账号');
    else if(!aiStatus.enabled||!aiStatus.configured)showVisionStatus(aiStatus.enabled?'识别服务未配置':'截图识别未启用',
      aiStatus.administrator?'/console/plugins/lemonslice-sleepisle':'',aiStatus.administrator?'配置服务':'');
    else showVisionStatus('当前账号无识别权限');
  } catch {showVisionStatus('识别状态读取失败');}
  updateRecognizeButton();
}
async function captureRequest(){
  const csrfResponse=await fetch('api/csrf',{credentials:'same-origin',cache:'no-store'});
  if(!csrfResponse.ok)throw new Error('无法连接识别服务，请重试');
  const csrf=await csrfResponse.json(),headers={'Content-Type':'application/json'};
  if(csrf.token)headers[csrf.headerName]=csrf.token;
  return async (kind,files)=>{
    const images=await Promise.all(files.map(file=>new Promise((resolve,reject)=>{
      const reader=new FileReader();
      reader.onload=()=>resolve({dataUrl:reader.result});
      reader.onerror=()=>reject(new Error('无法读取截图 '+file.name));
      reader.readAsDataURL(file);
    })));
    captureProgress(kind==='auto'?'正在判断截图类型':'正在识别截图');
    const response=await fetch('api/recognize',{method:'POST',credentials:'same-origin',headers,body:JSON.stringify({kind,images})});
    const raw=await response.json().catch(()=>null);
    if(!response.ok||!raw)throw Object.assign(new Error(raw?.message||'截图识别失败，请重试'),{status:response.status});
    return raw;
  };
}
const capturePictures=indices=>indices.map(index=>({index,file:gallery.files[index]}));
const batchOrder=(a,b)=>a.indices[0]-b.indices[0];
const showCaptureCount=(done,total)=>{if(done<total)captureProgress('已处理 '+done+' / '+total+' 张截图');};
async function retryPokemonBatch(items,request){
  const unresolved=items.filter(row=>!row.profile);
  const automatic=unresolved.filter(row=>!row.manual).flatMap(row=>row.indices).sort((a,b)=>a-b);
  const kept=items.filter(row=>row.profile);
  if(automatic.length){
    const result=await recognizeCapture(catalog,'pokemon-batch',capturePictures(automatic),{request,progress:showCaptureCount});
    kept.push(...result.items);
  }
  for(const row of unresolved.filter(row=>row.manual))kept.push(await recognizePokemonGroup(catalog,capturePictures(row.indices),request));
  return {kind:'pokemon-batch',items:kept.sort(batchOrder)};
}
async function recognize(){
  const kind=val('captureKind'),request=await captureRequest();
  if(recognition?.kind==='pokemon-batch')recognition=await retryPokemonBatch(recognition.items,request);
  else{
    const pictures=capturePictures(gallery.files.map((_,i)=>i));
    recognition=kind==='pokemon'
      ?{kind:'pokemon-batch',items:[await recognizePokemonGroup(catalog,pictures,request)]}
      :await recognizeCapture(catalog,kind,pictures,{request,progress:showCaptureCount});
    recognitionId=crypto.randomUUID();
  }
  if(kind==='auto')updateCaptureKind(recognition.kind);
  recognitionView();
  if(recognition.kind!=='pokemon-batch')status('识别完成，请核对');
}
function runCapture(work=recognize){
  if(!gallery.files.length||!aiStatus.canRecognize)return;
  return perform(async()=>{
    busy=true;updateRecognizeButton();captureProgress('正在读取截图');
    try{await work();captureProgress();}
    catch(error){if(error.code==='capture-kind')captureProgress(error.message,false);else{captureProgress();reportFailure(error);}}
    finally{busy=false;}
  }).finally(updateRecognizeButton);
}
function regroupCapture(indices){
  try{validateCaptureFiles(indices.map(index=>gallery.files[index]));}catch(error){reportFailure(error);return;}
  return runCapture(async()=>{
    const {unchanged,changed}=regroupPokemonBatch(recognition.items,indices),request=await captureRequest();
    const rows=[...unchanged];
    for(const group of changed)rows.push(await recognizePokemonGroup(catalog,capturePictures(group),request));
    recognition.items=rows.sort(batchOrder);recognitionView();gallery.select(indices[0]);
  });
}

function readProfileForSpecies(){return readProfile(draft.speciesId);}
function readWeekBerries(){
  const tiles=[...document.querySelectorAll('[data-week-berry]')];if(!tiles.length)return Array.from({length:3},(_,i)=>val('weekFavorite'+i)).filter(Boolean);
  const selected=tiles.filter(el=>el.checked).map(el=>el.dataset.weekBerry),main=document.querySelector('[data-week-main]:checked')?.dataset.weekMain;
  return main?[main,...selected.filter(id=>id!==main)]:selected;
}
function updateWeekFields(id){
  const island=islandById(id),record=state.islands[id];
  $('weekAreaBonus').value=id===state.islandId?state.settings.areaBonus:record?.areaBonus||0;
  $('weekBerryFields').innerHTML=weekViews.berryFields(id);$('weekExpertFields').hidden=!island.expert;
}
function enrichChoices(field,items) {
  const labels={speed:'帮忙速度',ingredient:'食材几率',skill:'技能几率',energy:'活力回复',exp:'经验获得'};
  return items.map(raw=>{
    const item={...raw},key=String(item.id);
    const mon=['species','batchSpecies'].includes(field)?catalog.pokemon.get(key):null;
    const owned=/^member\d/.test(field)?state.profiles.find(p=>p.id===key):null;
    const recipe=catalog.recipes.get(key)||(key.startsWith('mixed-')?mixedRecipe(key.slice(6)):null);
    if(mon){item.specialty={kind:mon.specialty,label:SPECIALTY_LABELS[mon.specialty]||'复合',icon:SPECIALTY_ICONS[mon.specialty]};item.image=field==='species'&&draft.shiny?(mon.shinyImage||mon.image):mon.image;item.symbol='?';item.hint='No.'+String(mon.dex).padStart(3,'0')+(!mon.image?' · 暂无图片':'');item.search=mon.dex+' '+mon.key;item.kind='pokemon-option';}
    else if(owned){const sp=catalog.pokemon.get(owned.speciesId);item.name=owned.nickname||sp.name;item.image=owned.shiny?sp.shinyImage:sp.image;item.hint='Lv.'+(owned.level||'?')+' · '+sp.name;item.partnerMeta={level:'Lv.'+(owned.level||'?')};item.aliases=sp.aliases;
      item.disabled=Array.from({length:5},(_,i)=>'member'+i).some(id=>id!==field&&val(id)===key);
      item.kind='pokemon-option';}
    else if(recipe){item.image=recipe.image||mixedRecipe(state.dishType).image;item.hint=recipe.mixed||/^recognizedRecipe\d+$/.test(field)?'':('Lv.'+(state.settings.recipeLevels[recipe.id]||1)+' · '+recipe.quantity+' 个食材');item.foods=/^recognizedRecipe\d+$/.test(field)?[]:recipe.ingredients.map(x=>({...catalog.ingredients.get(x.id),quantity:x.quantity}));item.search=item.foods.map(x=>[x.name,...x.aliases].join(' ')).join(' ');item.kind='recipe-option';}
    else if(catalog.ingredients.has(key)){const food=catalog.ingredients.get(key);item.image=food.image;item.aliases=food.aliases;item.hint=/^recognizedFood\d+$/.test(field)?'':item.quantity?'×'+item.quantity:food.energy+' 基础能量';item.kind='ingredient-option';}
    else if(catalog.berries.has(key)){const berry=catalog.berries.get(key);item.image=berry.image;item.aliases=berry.aliases||[];item.kind='berry-option';item.disabled=Array.from({length:3},(_,i)=>'weekFavorite'+i).some(id=>id!==field&&val(id)===key);}
    else if(field==='weekIslandId'){const island=islandById(key);item.image=island?.image;item.hint=(state.islands[key]?.areaBonus||0)+'%';item.kind='island-option';}
    else if(field==='nature'&&catalog.natures.has(key)){const n=catalog.natures.get(key);item.hint='';item.stats=n.up===n.down?[{label:'能力无变化',direction:'neutral'}]:[{label:labels[n.up]||n.up,direction:'up'},{label:labels[n.down]||n.down,direction:'down'}];item.kind='nature-option';}
    else if(/^sub\d/.test(field)&&catalog.subskills.has(key)){const sub=catalog.subskills.get(key);item.symbol=key.match(/ [SML]$/)?.[0]?.trim()||'✦';item.kind='skill-option';item.tone=subskillTone(key);
      item.disabled=UNLOCKS.some((_,i)=>'sub'+i!==field&&val('sub'+i)===key);const fx=sub.effects;item.hint=fx.speed?'速度 +'+Math.round(fx.speed*100)+'%':fx.ingredient?'食材 +'+Math.round(fx.ingredient*100)+'%':fx.skill?'技能 +'+Math.round(fx.skill*100)+'%':fx.carry?'持有上限 +'+fx.carry:fx.berries?'每次多 1 颗树果':fx.helpingBonus?'全队帮忙加速':fx.skillLevel?'主技能等级 +'+fx.skillLevel:'';}
    else if(['dishType','teamType','weekDishType'].includes(field)){item.image=mixedRecipe(key).image;item.kind='dish-option';}
    else if(field==='gender'){item.symbol=key==='male'?'♂':key==='female'?'♀':'—';item.kind='gender-option';}
    else if(field==='ribbon'){item.image=Number(key)?'img/misc/ribbon'+key+'.png':null;item.symbol='—';item.kind='ribbon-option';}
    else if(key==='auto'||field==='targetRecipe'){item.image=mixedRecipe(state.dishType).image;}
    return item;
  });
}
function updateMealStrategy(){
  const strategy=val('mealStrategy');
  $('mealTargetField').hidden=!['balanced','target'].includes(strategy);
  $('foodConditions').querySelector('.meal-strategy-settings .help-popup').textContent=helpText(mealStrategyHelp[strategy]);
}
function openGameDialog(id,fromAction=false) {
  const dialog=$(id);if((actionPending&&!fromAction)||!dialog||dialog.open)return;
  if(id==='reserveDialog')refreshReserveCards();
  if(id==='teamPlus')$('plusFriendship').disabled=!$('goPlusEnabled').checked;
  if(id==='foodConditions'){
    updateMealStrategy();
    $('potSunday').hidden=!mealWindow(preparationTiming(state,foodDraft).at).sunday;
  }
  dialog.querySelector('.dialog-status')?.remove();
  dialogSnapshots.set(dialog,[...dialog.querySelectorAll('input:not([type=file]),select,textarea')].map(el=>({el,id:el.id,value:el.value,checked:el.checked})));
  dialog.showModal();
  dialog.querySelector('.dialog-body')?.scrollTo(0,0);
}
document.addEventListener('close',event=>{
  const dialog=event.target;if(!(dialog instanceof HTMLDialogElement)||!dialog.isConnected||dialog.id==='picturePicker')return;
  try {
    if(dialog.hasAttribute('data-profile-dialog')&&page==='judge'){
      const next=readProfile();
      $('carry').value=next.carry??'';
      $('observedFrequency').value=next.observedFrequency??'';
      if(JSON.stringify(next)!==JSON.stringify(draft))updateProfile(next,'details');
    }
    else if(dialog.id==='teamLocks'){
      locked=new Set([...document.querySelectorAll('[data-locked]:checked')].map(x=>x.dataset.locked));
      teamWorker?.terminate();teamWorker=null;teamResult=null;if(page==='team')renderTeam();
    }
    else if(dialog.id==='weekDialog'){renderShared();$('weekSummary').querySelector('.week-summary')?.focus();}
    else if(!['captureDialog','archiveTools','calendarDetails','calendarAdmin'].includes(dialog.id)){
      for(const saved of dialogSnapshots.get(dialog)||[]){if(saved.el.type==='checkbox')saved.el.checked=saved.checked;else if(saved.id&&picturePicker?.fields.has(saved.id))picturePicker.refresh(saved.id,saved.value);else saved.el.value=saved.value;}
    }
  }catch(error){reportFailure(error);}
  setTimeout(flushArchiveRender,0);
},true);
document.addEventListener('cancel',event=>{if(actionPending)event.preventDefault();},true);
document.addEventListener('submit',event=>{
  const form=event.target;
  if(form.id!=='boxFilterForm')return;
  event.preventDefault();
  if(actionPending)return;
  const data=new FormData(form),score=data.get('minScore');
  boxFilters={growth:data.getAll('growth'),specialties:data.getAll('specialty'),berries:data.getAll('berry'),ingredients:data.getAll('ingredient'),
    shiny:data.has('shiny'),minScore:score===''?null:Number(score)};
  $('boxFilterDialog').close();
  renderBox();
  document.querySelector('[data-dialog="boxFilterDialog"]')?.focus();
});
function filterGrid(input){
  const q=normalizeName(input.value),parent=$(input.dataset.filter);
  if(!parent)return;
  const items=[...parent.querySelectorAll('[data-filter-text]')];
  for(const item of items)item.hidden=Boolean(q&&!normalizeName(item.dataset.filterText).includes(q));
  const empty=parent.querySelector('[data-filter-empty]');
  if(empty)empty.hidden=!q||!items.length||items.some(item=>!item.hidden);
}
document.addEventListener('input',event=>{
  if(event.target.matches('[data-island-bonus]')){
    clearTimeout(islandAutoTimer);const field=event.target;status('');
    islandAutoTimer=setTimeout(()=>{if(field.isConnected&&!actionPending)field.dispatchEvent(new Event('change',{bubbles:true}));},600);return;
  }
  if(event.target.id==='boxSearch')boxSearch=event.target.value;
  if(event.target.dataset.filter)filterGrid(event.target);
});

async function boot() {
  const [response,details]=await Promise.all([fetch('data/catalog.json',{cache:'no-cache'}),fetch('data/game-details.json',{cache:'no-cache'})]);
  if(!response.ok||!details.ok)throw new Error('图鉴资料未能载入');
  catalog=new Catalog({...await response.json(),gameDetails:await details.json()});guestStore=new Store(catalog,localStorage);
  const archiveResponse=await fetch('api/archive',{credentials:'same-origin',cache:'no-store'});
  if(archiveResponse.ok){
    store=new AccountStore(catalog,new AccountTransport(),await archiveResponse.json());
    $('archiveStatus').innerHTML=archiveStatusContent(false,store.accountName);$('refreshArchive').hidden=false;
    try{const local=guestStore.load();$('migrateArchive').hidden=!(local.profiles.length||Object.values(local.inventory).some(n=>n>0)||local.plans.length);}catch{}
  }else if(archiveResponse.status===401){store=guestStore;$('archiveStatus').innerHTML=archiveStatusContent(true);$('archiveLogin').hidden=false;}
  else throw new Error('读取失败，存档未更改。请稍后重试');
  state=store.load();draft=catalog.profile({speciesId:'9',level:1,skillLevel:1});
  picturePicker=new PicturePicker(enrichChoices);
  gallery=createCaptureGallery({
    validate:checkCaptureFiles,onError:reportFailure,
    allowEdit:()=>!actionPending&&(!recognition||confirm('修改截图会清空校对结果，继续吗？')),
    onEdit:()=>{if(sharedBatchId)clearSharedCapture();discardRecognition();captureProgress();}
  });
  const viewContext={e,image,monImage,planFor,select,number,countInput,input,checkbox,button,recipeChoices,capacityForm,fmt,help,evolutionMaterials,
    read:()=>({catalog,state,draft,locked,foodDraft,recommendedRecipeId,currentTeamReport,teamActivity,teamTarget,teamType,hasTeamResult:Boolean(teamResult?.teams.length),boxSearch,boxFilters,boxSort})};
  gameViews=createGameViews(viewContext);weekViews=createWeekViews({...viewContext,modal:gameViews.modal});viewContext.weekViews=weekViews;
  eventCalendar=new EventCalendarView($('eventCalendar'),{escape:e,help,onFeed:refreshTeamActivity});eventCalendar.load();
  const calendarAdmin=new CalendarAdmin({escape:e,onSaved:async()=>{if(eventCalendar.loading)await eventCalendar.loading;await eventCalendar.load();}});
  $('manageCalendar').onclick=()=>{if(aiStatus.administrator){$('settingsLink').open=false;calendarAdmin.open();}};
  $('refreshCalendar').insertAdjacentHTML('afterbegin',cloudDownloadIcon);
  document.querySelector('[data-dialog="archiveTools"]').insertAdjacentHTML('afterbegin',folderIcon);
  $('refreshCalendar').onclick=async()=>{
    const control=$('refreshCalendar');if(control.disabled||!aiStatus.administrator)return;
    const label=control.querySelector('.action-label');
    control.disabled=true;label.textContent='同步中…';control.setAttribute('aria-busy','true');status('正在同步官方公告…',false,'info');
    try{
      const result=await eventCalendar.refresh();
      if(!result.enabled)status('请先在后台开启活动日历',false,'info');
      else if(result.status==='stale')status('同步未完成，已保留原日历',true);
      else if(result.status==='refreshing')status('公告同步中，稍后刷新查看',false,'info');
      else status('日历已刷新');
    }catch(error){status(error.message||'公告同步失败，请重试',true);}
    finally{control.disabled=false;label.textContent='同步公告';control.removeAttribute('aria-busy');}
  };
  navigation=createNavigation(window,path=>navigate(path,true).catch(reportFailure));
  document.querySelector('.skip-link').onclick=event=>{
    event.preventDefault();$('content').focus({preventScroll:true});revealTool($('content'),true);
  };
  $('captureDialog').addEventListener('close',()=>{
    if(!$('captureDialog').open&&navigation.current()==='box/import')navigation.leave('box');
  });
  showPage(navigation.current(),{restore:true});await restoreSavedPlanning();updateCaptureHelp();
  const aiReady=loadAiStatus().then(()=>{if(aiStatus.administrator&&new URLSearchParams(location.search).get('manage')==='calendar')calendarAdmin.open();});
  $('backupHelp').innerHTML=help('包含盒子、背包、菜谱、预留、配餐方案、队伍和小岛设置。导入会覆盖当前存档。','备份范围');
  const tabResizeObserver=new ResizeObserver(()=>['.tabs','.grade-list','.meal-timing','#shareCaptureKinds','#pokemonCaptureModes'].forEach(selector=>syncSegment(selector)));
  for(const selector of ['.tabs','#shareCaptureKinds','#pokemonCaptureModes'])tabResizeObserver.observe(document.querySelector(selector));
  document.addEventListener('toggle',event=>{if(event.target.id==='gradeDetails'&&event.target.open)syncSegment('.grade-list');},true);
  if(store instanceof AccountStore){
    archiveSync=new ArchiveSync({store,apply:acceptArchive,canPull:()=>!document.hidden&&!actionPending&&!busy,onError:reportFailure,onSynced:()=>status('已同步最新存档')});
    archiveSync.start();
  }
  document.addEventListener('visibilitychange',()=>{if(!document.hidden){updateWeekReminder();eventCalendar?.render();eventCalendar?.load();flushArchiveRender();refreshFoodClock();refreshTeamActivity();}});
  document.addEventListener('focusout',event=>{
    if(event.target.id==='cookingTime'&&!event.target.value)event.target.value=event.target.defaultValue;
    setTimeout(flushArchiveRender,100);
  });
  setInterval(()=>{if(!document.hidden){updateWeekReminder();eventCalendar?.render();refreshFoodClock();refreshTeamActivity();}},60000);
  setInterval(()=>{if(!document.hidden)eventCalendar?.load();},300000);
  document.addEventListener('click',async event=>{
    const sharedKind=event.target.closest('[data-share-kind]');
    if(sharedKind){
      const wasAuto=val('captureKind')==='auto';
      openCapture(sharedKind.dataset.shareKind,{keepFiles:true});
      if(wasAuto)await runCapture();
      return;
    }
    const pokemonMode=event.target.closest('[data-pokemon-mode]');
    if(pokemonMode){openCapture(pokemonMode.dataset.pokemonMode,{keepFiles:true});return;}
    const choice=event.target.closest('[data-team-choice]');
    if(choice&&teamResult&&!teamWorker&&!actionPending){
      const index=Number(choice.dataset.teamChoice);
      if(!teamResult.teams[index]||index===teamChoice)return;
      teamChoice=index;
      $('teamResults').innerHTML=teamView();
      $('teamResults').querySelectorAll('[data-team-choice]')[index].focus({preventScroll:true});
      return;
    }
    const bonus=event.target.closest('[data-bonus-toggle]');
    if(bonus&&!actionPending){
      const editor=$(bonus.getAttribute('aria-controls'));
      editor.hidden=!editor.hidden;
      bonus.setAttribute('aria-expanded',String(!editor.hidden));
      return;
    }
    const capture=event.target.closest('[data-import]');if(capture){openCapture(capture.dataset.import);return;}
    const manual=event.target.closest('[data-import-manual]');if(manual&&!actionPending){$('captureDialog').close();openGameDialog('inventoryDialog');return;}
    const growth=event.target.closest('[data-growth-id],[data-growth-filter],[data-growth-back]');
    if(growth&&page==='training'&&!actionPending){
      if(growth.hasAttribute('data-growth-back')){
        growthSelected=false;renderTraining();window.scrollTo({top:growthScroll,behavior:'instant'});
      }else if(growth.dataset.growthFilter){
        growthFilter=growth.dataset.growthFilter;trainingId=null;growthSelected=false;renderTraining();
        navigation.select(trainingId);
        const list=document.querySelector('.grow-list');if(list)list.scrollTop=0;
        document.querySelector('[data-growth-filter][aria-pressed=true]')?.focus({preventScroll:true});
      }else{
        growthScroll=window.scrollY;trainingId=growth.dataset.growthId;growthSelected=true;
        navigation.select(trainingId);renderTraining();
        if(mobileLayout())revealTool($('content'),true);
        else document.querySelector('.grow-row[aria-pressed=true]')?.focus({preventScroll:true});
      }
      return;
    }
    const pot=event.target.closest('[data-pot-add]');if(pot&&!actionPending){$('skillBonus').value=Math.min(200,Math.max(0,Number($('skillBonus').value||0)+Number(pot.dataset.potAdd)));$('actualPot').value='';return;}
    const reset=event.target.closest('[data-pot-reset]');if(reset&&!actionPending){$('skillBonus').value=0;$('actualPot').value='';return;}
    const step=event.target.closest('[data-step]');if(step&&!actionPending){const field=$(step.dataset.step),amount=Number(field.step)||1;field.value=String(Math.max(Number(field.min),Math.min(Number(field.max),Number((Number(field.value||0)+Number(step.dataset.direction)*amount).toFixed(2)))));field.dispatchEvent(new Event('change',{bubbles:true}));return;}
    const open=event.target.closest('[data-dialog]');if(open){openGameDialog(open.dataset.dialog);return;}
    const close=event.target.closest('[data-dialog-close]');if(close){close.closest('dialog')?.close();return;}
    const tile=event.target.closest('.recognition-card');
    if(tile&&event.target.closest('[data-edit-quantity]')){
      const quantity=tile.querySelector('[data-recognized-quantity]');
      quantity.focus();quantity.select();return;
    }
    if(tile&&!event.target.closest('button,input,label')){tile.querySelector('[data-recognized-include]').click();return;}
    const target=event.target.closest('button[data-action],button[data-page]');
    if(!target||actionPending)return;
    try {
      if(target.dataset.page){
        if(target.dataset.page==='training'){
          trainingId=target.dataset.id||null;growthSelected=!!trainingId;growthFilter='all';growthScroll=window.scrollY;
        }
        await navigate(target.dataset.page);
      }
      else await perform(()=>action(target.dataset.action,target));
    }catch(error){reportFailure(error);}
  });
  document.addEventListener('change',async event=>{
    try {
      if(/^recognized(?:Food|Recipe)\d+$/.test(event.target.id)){
        const tile=event.target.closest('.recognition-card'),food=(recognition.kind==='recipes'?catalog.recipes:catalog.ingredients).get(event.target.value),item=recognition.items[Number(tile.dataset.recognitionIndex)];
        tile.querySelector('.recognition-ingredient').innerHTML=(food?image(food.image,'',''):'<span class="recognition-placeholder">?</span>')+'<strong>'+e(food?.name||item.rawName)+'</strong>';
        tile.classList.toggle('needs-review',Boolean(item.conflict||!food));
        if(recognition.kind==='inventory')updateUnseenFoods();
      }else if(event.target.matches('[data-week-berry]')){
        const selected=[...document.querySelectorAll('[data-week-berry]:checked')].map(el=>el.dataset.weekBerry);
        if(selected.length>3){event.target.checked=false;status('最多选择三种树果',true);return;}
        document.querySelectorAll('[data-week-berry]').forEach(el=>el.disabled=selected.length>=3&&!el.checked);
        $('weekBerryCount').textContent=selected.length+' / 3';
        const main=document.querySelector('[data-week-main]:checked')?.dataset.weekMain||'';
        $('weekPrimaryBerries').innerHTML=weekViews.primaryFields(val('weekIslandId'),selected,main);status('');
      } else if(event.target.id==='weekIslandId'){updateWeekFields(val('weekIslandId'));
      } else if(event.target.matches('[data-island-bonus]')){
        clearTimeout(islandAutoTimer);if(actionPending)return;
        if(event.target.value==='')throw new Error('请输入 0–200 的营地加成');
        const field=event.target,focused=document.activeElement===field;
        const id=event.target.dataset.islandBonus,areaBonus=Number(event.target.value),island=islandById(id);
        await perform(()=>mutate(s=>{s.islands[id]={areaBonus,favorites:island.random?s.islands[id]?.favorites||[]:[...island.berries],currentTeam:s.islands[id]?.currentTeam||[]};if(id===s.islandId)s.settings.areaBonus=areaBonus;rememberIsland(s);}));
        field.closest('.island-entry').querySelector('.bonus-trigger b').textContent='+'+areaBonus+'%';
        meal=null;teamResult=null;renderShared();if(focused&&field.isConnected)field.focus();status('营地加成已保存');
      } else if(event.target.id==='boxSort'){
        boxSort=event.target.value;renderBox();$('boxSort').focus({preventScroll:true});
      } else if(/^member\d$/.test(event.target.id)){
        await perform(()=>teamSettings());teamResult=null;renderTeam();
      } else if(event.target.id==='goPlusEnabled'){
        $('plusFriendship').disabled=!event.target.checked;
      } else if(event.target.matches('[data-evolution-materials]')){
        const id=event.target.dataset.evolutionMaterials,checks=new Set(evolutionMaterials());
        if(event.target.checked)checks.add(id);else checks.delete(id);evolutionMaterialChecks.set(evolutionMaterialKey(),checks);
        const dialog=$('evolutionDialog'),wasOpen=dialog?.open,scroll=dialog?.querySelector('.dialog-body')?.scrollTop??0;
        if(page==='judge')renderJudge();else renderTraining();
        if(wasOpen){
          openGameDialog('evolutionDialog');
          const updated=$('evolutionDialog');
          updated?.querySelector('.dialog-body')?.scrollTo(0,scroll);
          const checkbox=Array.from(updated?.querySelectorAll('[data-evolution-materials]')||[]).find(field=>field.dataset.evolutionMaterials===id);
          checkbox?.focus({preventScroll:true});
        }
      } else if(event.target.id==='cookingTime'&&event.target.value){
        const now=new Date();
        editMealTime(cookingTimeAt(event.target.value,now,completedMealSlots(state)));
        refreshCookingTime(event.target,now);
      } else if(event.target.id==='mealStrategy'){
        updateMealStrategy();
      } else if(['basePot','skillBonus','eventPotBonus'].includes(event.target.id)){
        $('actualPot').value='';
      } else if(page==='judge'&&(['level','skillLevel','nature','ribbon'].includes(event.target.id)||/^(sub|ing)\d$/.test(event.target.id))){
        updateProfile(readProfile(),event.target.id);
      } else if(event.target.id==='species'){
        updateProfile(changeProfileSpecies(catalog,readProfileForSpecies(),val('species')),'species');
      } else if(event.target.id==='dishType'){
        const type=val('dishType');await perform(async()=>{await mutate(s=>s.dishType=type);Object.assign(foodDraft,{type,mealRecipe:'auto',recipeLevel:1,currentPlanId:''});await ensureFoodMeal();renderFood();});
      } else if(event.target.id==='teamType'){
        teamType=val('teamType');teamTarget='';teamResult=null;$('teamResults').innerHTML=teamView();picturePicker.replace('targetRecipe',[{id:'',name:'按食材供给推荐'},...recipeChoices(teamType,false)],'');
      } else if(event.target.matches('[data-minimum]')){
        refreshReserveCards();
      } else if(event.target.id==='mealRecipe'){
        editMealDraft({mealRecipe:val('mealRecipe'),currentPlanId:''});
        refreshTimeHint();
        $('readyReservations').innerHTML=gameViews.readyReservations();
      } else if(event.target.id==='currentRecipeLevel'){
        const level=nullable('currentRecipeLevel'),recipeId=meal?.recipe.id;
        if(catalog.recipes.has(recipeId)){try{await perform(async()=>{await mutate(s=>s.settings.recipeLevels[recipeId]=level);renderFood();});}catch(error){if($('currentRecipeLevel'))$('currentRecipeLevel').value=state.settings.recipeLevels[recipeId]||1;throw error;}}
      } else if(event.target.id==='targetRecipe'){
        const target=val('targetRecipe');
        if(teamTarget!==target){
          teamTarget=target;teamWorker?.terminate();teamWorker=null;teamResult=null;renderTeam();
        }
      } else if(event.target.matches('[data-eligible]')){
        const id=event.target.dataset.eligible,value=event.target.checked;
        try{await perform(()=>mutate(s=>{s.profiles.find(x=>x.id===id).eligible=value;}));if(!value)locked.delete(id);teamResult=null;}
        catch(error){event.target.checked=!value;throw error;}
      }
    }catch(error){reportFailure(error);}
  });
  $('recognize').onclick=()=>runCapture();
  $('refreshArchive').onclick=()=>perform(async()=>{
    await archiveSync?.pull(true);
  }).catch(error=>reportFailure(error));
  $('migrateArchive').onclick=()=>perform(async()=>{
    const local=guestStore.load();if(!confirm('用本机草稿替换 '+store.accountName+' 的账号存档？建议先备份账号存档。本机草稿会保留。'))return;state=await store.importBackup(state.revision,local);meal=null;teamResult=null;await restoreSavedPlanning();render();status('本机草稿已导入当前账号');
  }).catch(error=>reportFailure(error));
  $('exportBackup').onclick=()=>{
    const blob=new Blob([JSON.stringify({...state,meals:[]},null,2)],{type:'application/json'});
    const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='SleepIsle-backup.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  };
  $('backupFile').onchange=async()=>{
    try {
      const file=$('backupFile').files[0];if(!file)return;if(file.size>5*1024*1024)throw new Error('备份不能超过 5 MiB');
      const imported=validateState(catalog,JSON.parse(await file.text()));
      if(!confirm('导入 '+imported.profiles.length+' 只宝可梦的备份，并替换当前存档？建议先导出当前资料。'))return;
      await perform(async()=>{state=await store.importBackup(state.revision,imported);meal=null;teamResult=null;locked.clear();await restoreSavedPlanning();render();status('备份已导入');});
    }catch(error){reportFailure(error);}finally{$('backupFile').value='';}
  };
  window.addEventListener('storage',async event=>{
    if(store.key&&event.key===store.key){try{state=store.load();meal=null;teamResult=null;await restoreSavedPlanning();render();status('其他页面已更新草稿');}catch(error){reportFailure(error);}}
  });
  setupInstall(message=>status(message,true));$('archiveLogin').href=loginReturnUrl();await resumeSharedCapture(aiReady);
}
document.addEventListener('error',event=>{if(event.target instanceof HTMLImageElement)event.target.hidden=true;},true);
boot().catch(error=>{
  reportFailure(error);
  $('content').innerHTML='<div class="game-panel game-state game-state-error"><strong>资料载入失败</strong><button type="button" class="primary" id="retryBoot">重新载入</button></div>';
  $('retryBoot').onclick=()=>location.reload();
});
