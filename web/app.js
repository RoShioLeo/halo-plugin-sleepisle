import { Catalog, UNLOCKS, INGREDIENT_UNLOCKS, normalizeName } from './core/catalog.js';
import {chevronRightIcon,cloudDownloadIcon,folderIcon,loadingDots} from './icons.js';
import { grade, production,profileAtLevel } from './core/math.js';
import {ingredientUses} from './core/uses.js';
import {evaluateTeam} from './core/team.js';
import {trainingAdvice,trainingContext,TRAINING_LEVEL_CAP} from './core/training-advice.js';
import {completedMealSlots,localMealSlot,localMealTime,mealWindow,previousMealWindow} from './core/meal-planner.js';
import { DISH_TYPES, getRecipe, mixedRecipe, potCapacity } from './core/food.js';
import { Store, validateState } from './core/storage.js';
import { mergeProfileEdits } from './core/profile-edits.js';
import {replaceSingleMeal,selectSingleMeal,materializeSingleMeal,needsNewMeal} from './core/single-meal.js';
import {mealRecipeChoice} from './core/meal-selection.js';
import {cookingTimeAt,earlierMealUses,inventoryTime,inventoryHours,nextMealPreparation,previousMealTime,preparationTiming,planningPreparation,savedPreparation} from './core/preparation.js';
import { AccountStore,AccountTransport } from './core/account.js';
import {bagSnapshot,confirmedRecipeLevels} from './core/recognition.js';
import {recognizeCapture,recognizePokemonGroup,regroupPokemonBatch} from './core/capture-recognition.js';
import { PicturePicker,ingredientCount,emptyState } from './picker.js';
import { FormDraft,canRefreshView } from './form-draft.js';
import { ArchiveSync } from './archive-sync.js';
import { createGameViews,subskillTone,exhaustedExtras } from './game-view.js';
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
const help=(text,label='查看说明',graphic=infoIcon)=>{const id='help-'+(++helpSequence);return '<span class="inline-help" tabindex="0" role="img" aria-label="'+e(label)+'" aria-describedby="'+id+'">'+graphic+'<span class="help-popup" popover="manual" role="tooltip" id="'+id+'">'+e(text)+'</span></span>';};
let activeHelp=null;
function hideHelp(){const popup=activeHelp?.querySelector('.help-popup');if(popup?.isConnected&&popup.matches(':popover-open'))popup.hidePopover();activeHelp=null;}
function showHelp(trigger){
  if(activeHelp!==trigger)hideHelp();activeHelp=trigger;
  const popup=trigger.querySelector('.help-popup');if(!popup.matches(':popover-open'))popup.showPopover();
  const anchor=trigger.getBoundingClientRect(),box=popup.getBoundingClientRect(),width=document.documentElement.clientWidth;
  popup.style.left=Math.max(16,Math.min(anchor.left,width-box.width-16))+'px';
  popup.style.top=(anchor.bottom+8+box.height<=innerHeight-16?anchor.bottom+8:Math.max(16,anchor.top-box.height-8))+'px';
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
  return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+shape+'</svg><span class="archive-label">'+e(local?'本机存档':'账号存档 · '+name)+'</span>'+help(local?'资料保存在当前浏览器。登录后可主动导入账号，在其他设备继续使用。':'资料保存在当前博客账号，可在其他设备登录后读取。','存档说明');
}
let catalog,store,state,page='judge',draft,evalLevel=30,judged=false,meal=null,recommendedRecipeId=null;
let aiStatus={canRecognize:false},recognition=null,recognitionId=null,files=[],imageUrls=[],busy=false;
let sharedBatchId=null;
let teamResult=null,teamResultKey=null,teamWorker=null,currentTeamReport=null,teamActivity=null,locked=new Set();
let teamChoice=0;
let boxSearch='',boxFilters={specialties:[],berries:[],ingredients:[],shiny:false,minScore:null};
const evolutionMaterialChecks=new Map();
const evolutionMaterialKey=()=>JSON.stringify([draft?.id,draft?.speciesId,draft?.nature,draft?.level,draft?.ingredients,draft?.subskills,draft?.ribbon]);
const evolutionMaterials=()=>[...(evolutionMaterialChecks.get(evolutionMaterialKey())||[])];
let guestStore,picturePicker,gameViews,weekViews,eventCalendar,actionPending=false;
let islandAutoTimer=null,statusTimer=null;
let profileBaseline=null,archiveSync=null,remoteRenderPending=false;
const formDraft=new FormDraft(()=> $('content'),()=>picturePicker);
const statusBox=$('status');
let sourceIndex=0,sourceZoom=1;
const foodDraft={type:'',mealRecipe:'auto',recipeLevel:1,currentPlanId:'',avoidOtherRecipes:true,hours:null,forecastAt:null};let renderedFoodSlot,teamTarget='',teamType='';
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
function selectCaptureSource(index){
  if(!imageUrls.length)return;
  sourceIndex=Math.max(0,Math.min(imageUrls.length-1,index));sourceZoom=1;
  for(const id of ['captureOriginalImage','captureSourceImage']){const img=$(id);img.hidden=false;img.alt='原始截图 '+(sourceIndex+1)+'：'+files[sourceIndex].name;img.src=imageUrls[sourceIndex];}
  $('captureSourceCount').textContent=(sourceIndex+1)+' / '+imageUrls.length;
  $('capturePrevious').disabled=sourceIndex===0;$('captureNext').disabled=sourceIndex===imageUrls.length-1;
  document.querySelectorAll('[data-view-capture]').forEach(el=>el.setAttribute('aria-pressed',String(Number(el.dataset.viewCapture)===sourceIndex)));
  $('captureOriginal').hidden=false;$('captureOriginal').querySelector('.capture-original-scroll').scrollTop=0;
  $('captureSourceViewport').scrollTop=0;$('captureSourceViewport').scrollLeft=0;sizeCaptureSource();
}
function sizeCaptureSource(){
  const img=$('captureSourceImage');if(!img.naturalWidth||!$('captureSourceDialog').open)return;
  const fit=Math.min(img.naturalWidth,Math.max(1,$('captureSourceViewport').clientWidth-32));
  img.style.width=Math.round(fit*sourceZoom)+'px';$('captureZoomValue').textContent=Math.round(fit*sourceZoom/img.naturalWidth*100)+'%';
  $('captureZoomOut').disabled=sourceZoom<=.5;$('captureZoomIn').disabled=sourceZoom>=8;
}
function openCaptureSource(){
  if(!imageUrls.length)return;
  const dialog=$('captureSourceDialog');if(!dialog.open)dialog.showModal();sizeCaptureSource();
}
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
function productionView(p,level) {
  const projected=profileAtLevel(catalog,p,level),r=production(catalog,projected,forecastSettings(state));
  if(!r.available)return notice(['Lv.'+level+' 日均预估待补齐：'+r.missing.join('、')]);
  return '<h3>Lv.'+level+' 日均估算 '+help('平均帮忙倍率 '+fmt(state.settings.energyMultiplier,2)+'；白天每 '+fmt(state.settings.collectionHours,1)+' 小时收取，夜间按 8.5 小时不收取估算。'+(level!==p.level?'预览按目标等级解锁食材与副技能；面板携带量和主技能等级按副技能差额调整，不假设进化或种子投入。':''))+'</h3>'+
    '<div class="metrics"><div class="metric"><strong>'+fmt(r.rates.frequency)+'</strong><span>面板间隔 / 秒</span></div><div class="metric"><strong>'+fmt(r.triggers,2)+'</strong><span>预计技能次数 / 日</span></div><div class="metric"><strong>'+fmt(r.berries,1)+'</strong><span>预计树果 / 日</span></div></div>'+
    '<div class="section-caption"><h3>普通帮忙食材 / 日</h3></div><div class="ingredient-count-list">'+Object.entries(r.ingredients).map(([id,n])=>ingredientCount(catalog.ingredients.get(id),fmt(n,1))).join('')+'</div>'+
    '<p class="metadata">'+e(r.effect.name)+' · Lv.'+projected.skillLevel+' · '+(r.effect.amount==null?'特殊效果':fmt(r.effect.amount,1))+' / 次 '+help('日均估算不保证每餐前收齐；暂未折算的特殊技能会单独提示。')+'</p>'+notice(r.warning?[r.warning]:[]);
}
function usesView(p,level){
  const usage=ingredientUses(catalog,p,{profiles:state.profiles,settings:forecastSettings(state),type:state.dishType,plans:state.plans,inventory:state.inventory},level);
  if(!usage.available)return '';
  const rows=usage.items.map(x=>{
    const peer=x.bestPeer&&state.profiles.find(p=>p.id===x.bestPeer.id);
    return '<article class="usage-item"><div class="usage-item-heading"><strong>'+e(catalog.ingredients.get(x.id).name)+'</strong>'+ingredientCount(catalog.ingredients.get(x.id),fmt(x.daily,1))+'</div><div class="usage-details">'+
      (x.recipe?'<div class="usage-detail">'+image(x.recipe.image,'','')+'<span><small>料理供给</small><strong>'+e(x.recipe.name)+'</strong><span>约 '+fmt(x.recipe.ingredientPortions,1)+' 份 / 日</span></span></div>':'')+
      '<div class="usage-detail">'+(peer?monImage(peer,''):'')+'<span><small>盒中最高供给</small><strong>'+e(x.bestPeer?x.bestPeer.name:'暂无其他伙伴')+'</strong>'+(x.bestPeer?'<span>Lv.'+x.bestPeer.level+' · '+fmt(x.bestPeer.daily,1)+' / 日</span>':'')+'</span></div></div>'+(x.reserveMissing?'<span class="usage-reserve">预留还缺 '+x.reserveMissing+'</span>':'')+'</article>';
  }).join('');
  return '<section class="usage-panel"><div class="section-caption"><h3>食材用途 / 日</h3>'+help('按所选等级的普通帮忙产量估算。料理供给只表示这项食材可支持的份数，其他主料仍需另备。盒中伙伴按实际等级比较。'+(usage.unknownPeers?'另有 '+usage.unknownPeers+' 只伙伴资料不全，尚未比较。':''))+'</div><p class="usage-advice">'+e(usage.advice)+(usage.projected?' · Lv.'+level+' 预览':'')+'</p><div class="usage-list">'+rows+'</div></section>';
}
let trainingArchive=null,trainingInputs;
function trainingFor(profile,confirmedTargets=[]){
  if(trainingArchive!==state){
    trainingArchive=state;
    trainingInputs=trainingContext(catalog,{...state,settings:forecastSettings(state)});
  }
  return trainingAdvice(catalog,profile,trainingInputs,{confirmedTargets});
}
function gradeView(detailsOpen) {
  if(!judged)return '<h2>培养建议</h2>'+emptyState('img/mainskill/helps.png','待鉴定');
  const advice=trainingFor(draft,evolutionMaterials());
  const g=grade(catalog,draft,evalLevel,state.settings.threshold);
  const levels=[draft.level,30,60,TRAINING_LEVEL_CAP].filter((level,i,list)=>level&&list.indexOf(level)===i);
  let details='<div class="grade-list">'+levels.map(n=>button('eval','Lv.'+n,'','data-level="'+n+'" aria-pressed="'+(n===evalLevel)+'"')).join('')+'</div>';
  if(g.available){
    if(g.score!==null)details+='<div class="grade-caption">同种效率 '+help('以同种、同等级的最高效率为 100。切换等级查看数值，培养建议按实际等级判断。','评分说明')+'</div>';
    details+='<div class="metrics">'+Object.entries({berry:'树果效率',ingredient:'食材效率',skill:'技能效率'}).map(([id,label])=>'<div class="metric"><strong>'+fmt(g.scores[id],1)+'</strong><span>'+label+'</span></div>').join('')+'</div>'+
      usesView(draft,evalLevel)+productionView(draft,evalLevel);
  }else details+=notice(g.missing,true);
  const heading='<div class="result-heading"><h2>培养建议</h2><span>留用线 '+state.settings.threshold+'</span></div>';
  const preview=g.level!==draft.level&&draft.level?'<span class="grade-preview">培养建议按 Lv.'+draft.level+' 计算</span>':'';
  return heading+gameViews.gradeSummary(g)+preview+gameViews.trainingAdvice(advice)+
    '<details class="plain training-grade" id="gradeDetails"'+(detailsOpen||!g.available?' open':'')+'><summary>评分与产出</summary>'+details+'</details>';
}
function renderJudge(slide=false){
  const detailsOpen=$('gradeDetails')?.open;
  const before=document.querySelector('.partner-sheet')?.getBoundingClientRect().top;
  $('content').innerHTML=gameViews.profileActions()+'<div class="split game-split judge-layout'+(judged?' judged':'')+'">'+gameViews.profile()+
    '<section id="gradePanel" class="game-panel result-panel" tabindex="-1">'+gradeView(detailsOpen)+'</section></div>';
  if(!judged&&before<0&&mobileLayout())window.scrollBy(0,document.querySelector('.partner-sheet').getBoundingClientRect().top-before);
  syncSegment('.grade-list',slide);formDraft.remember();
}
function capacityForm(extra='',now=new Date()) {
  const settings={...state.settings,sunday:mealWindow(now).sunday},levels=potExpansionPresets(catalog,state);
  const expansionHelp='登记已生效的扩锅，做完一餐后清零。快捷档位来自本周队伍，可叠加。';
  const presets=levels.length?'<div class="pot-presets">'+levels.map(n=>'<button type="button" data-pot-add="'+n+'">+'+n+'</button>').join('')+'</div>':'';
  const expansion='<div class="field"><span class="field-caption"><label for="skillBonus">已生效扩锅</label>'+help(expansionHelp)+'<button type="button" class="quiet" data-pot-reset>清零</button></span>'+countInput('skillBonus','已生效扩锅',settings.skillBonus,0,200)+'</div>';
  const inputs='<div class="pot-inputs">'+number('basePot','基础锅容量',settings.basePot,1,1000)+expansion+'</div>';
  const flags='<div class="pot-flags"><span id="potSunday" class="pot-flag"'+(settings.sunday?'':' hidden')+'>'+image('img/sunday.svg','','')+'<span>周日</span></span>'+(settings.goodCamp?'<span class="pot-flag" title="来自本周条件">'+image('img/misc/camp.png','','')+'<span>本周好露营券</span></span>':'')+'</div>';
  const advanced='<details class="plain"><summary>额外设置</summary><div class="field-grid">'+number('actualPot','游戏显示总容量',settings.actualPot,1,2000,'','填写游戏显示的总容量后直接采用。修改基础容量或扩锅时恢复自动计算。')+number('eventPotBonus','活动额外容量',settings.eventPotBonus,0,1000)+'</div>'+extra+'</details>';
  const summary='<div class="pot-capacity-summary">'+flags+'<strong id="potPreview" aria-live="polite">'+potCapacity(settings).total+' 个锅位</strong></div>';
  return '<div class="pot-controls">'+inputs+presets+summary+advanced+'</div>';
}
function recipeChoices(type,withMixed=true) {
  const list=[...catalog.recipes.values()].filter(r=>type==='all'||r.type===type).sort((a,b)=>(a.order||0)-(b.order||0));
  return withMixed?[mixedRecipe(type),...list]:list;
}
function renderInventory() {
  return '<div class="inventory-grid">'+ingredients().map(x=>'<div class="inventory-item">'+image(x.image,x.name,'')+
    '<label>'+e(x.name)+'<input type="number" min="0" max="9999" data-inventory="'+x.id+'" value="'+(state.inventory[x.id]||0)+'" aria-label="'+e(x.name)+'库存"></label></div>').join('')+'</div>';
}
function reservationForm() {
  return '<details class="plain"><summary>自选预留 · '+(Object.values(state.minimum).some(n=>n>0)||state.plans.length?'已设置':'未设置，不限制本餐')+'</summary>'+
    '<p class="muted metadata">按食材保留最低数量，或为未来菜谱保留几份。没选就不会自动留料；目标没攒够时保留已有储备。</p>'+
    '<div class="reservation-grid">'+ingredients().map(x=>'<label>'+e(x.name)+'<input type="number" min="0" max="9999" data-minimum="'+x.id+'" value="'+(state.minimum[x.id]||0)+'" aria-label="'+e(x.name)+'最低保留"></label>').join('')+'</div>'+
    '<div class="form-row" style="margin-top:16px">'+select('reserveRecipe','未来菜谱',[...catalog.recipes.values()],state.plans[0]?.recipeId||catalog.data.recipes[0].id)+
    number('reserveServings','份数',1,1,21)+button('add-plan','添加菜谱预留')+'</div>'+
    state.plans.map(x=>'<p>'+e(catalog.recipes.get(x.recipeId).name)+' ×'+x.servings+' '+button('remove-plan','移除','quiet','data-id="'+e(x.id)+'"')+'</p>').join('')+
    '<div class="actions">'+button('save-minimum','保存食材预留')+button('clear-reserves','清除全部预留','quiet')+'</div></details>';
}
function mealView(now=new Date()) {
  if(!meal)return '<h2>料理方案</h2>'+emptyState('img/mainskill/pot.png','待规划');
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
  const heading='<div class="result-title"><div><div class="meal-title-line"><h2>'+title+'</h2>'+timing+estimated+'</div><p class="recipe-name">'+e(meal.recipe.name)+'</p></div>'+image(meal.recipe.image,meal.recipe.name)+'</div>';
  const metrics='<div class="metrics meal-metrics"><div class="metric"><strong>'+fmt(meal.strength)+'</strong><span>'+'预计收益'+(!meal.cooked?help('追加食材基础能量 '+fmt(meal.extraEnergy)+'。','追加食材收益'):'')+'</span></div><div class="metric"><strong>'+meal.usedQuantity+' / '+meal.capacity.total+'</strong><span>使用容量</span></div>'+level+'</div>';
  if(meal.cooked)return heading+metrics+'<h3 class="meal-section-title">已用食材</h3><div class="cooked-ingredients">'+Object.entries(meal.used).filter(([,n])=>n>0).map(([id,n])=>ingredientCount(catalog.ingredients.get(id),n)).join('')+'</div>';
  if(!meal.ok){
    const elapsed=previousMeal?0:inventoryHours(state,now);
    const needed={...meal.used};
    for(const use of earlierMealUses(state,slot))for(const id of Object.keys(needed))needed[id]+=use.used[id]||0;
    const wait=waitForIngredients(needed,state.inventory,currentForecast(catalog,state),elapsed);
    return heading+notice(meal.issues,true)+(!previousMeal&&!wait.ready?'<p class="metadata">'+(wait.hours==null?'缺料暂无队伍供给':'预计还需 '+wait.hours+' 小时备齐')+'</p>':'')+'<div class="actions">'+button('adjust-meal','调整用料')+'<button type="button" data-import="inventory">更新背包</button></div>';
  }
  const rows=ingredients().filter(x=>(meal.used[x.id]||0)>0);
  const depleted=exhaustedExtras(meal);
  const warning=depleted.length?'<section class="meal-depletion"><h3>'+(meal.projected?'预计追加后用完':'追加后用完')+'</h3>'+
    depleted.map(([id,n])=>'<div>'+foodName(id)+'<strong>'+n+' → 0</strong></div>').join('')+'</section>':'';
  const confirmMeal=meal.projected?'<button type="button" class="primary" data-import="inventory">更新背包</button>':laterMeal?'<span class="metadata">未到餐次</span>':button('confirm-meal','已按此做饭','primary');
  return heading+
    metrics+warning+'<details class="meal-items"'+(!mobileLayout()||!depleted.length?' open':'')+'><summary>全部用料</summary>'+
    '<div class="table-wrap"><table><thead><tr><th>食材</th><th>总量</th><th>主料</th><th>追加</th><th>剩余</th></tr></thead><tbody>'+rows.map(x=>'<tr><td>'+foodName(x.id)+'</td><td><strong>'+meal.used[x.id]+'</strong></td><td>'+(meal.base[x.id]||0)+'</td><td>'+(meal.extra[x.id]||0)+'</td><td>'+(meal.remaining[x.id]||0)+'</td></tr>').join('')+'</tbody></table></div></details>'+
    notice(Object.entries(meal.reserve.missing).map(([id,n])=>catalog.ingredients.get(id).name+'的预留目标还缺 '+n))+
    '<div class="actions">'+confirmMeal+button('adjust-meal','调整用料','quiet')+'</div>';
}
function renderFood(){
  const now=new Date();
  renderedFoodSlot=mealWindow(now).key;
  syncMeal(now);
  foodDraft.type=state.dishType;
  if(foodDraft.mealRecipe!=='auto'&&getRecipe(catalog,foodDraft.mealRecipe)?.type!==state.dishType)foodDraft.mealRecipe='auto';
  if(!state.plans.some(x=>x.id===foodDraft.currentPlanId))foodDraft.currentPlanId='';
  const plan=state.mealPlanning;
  recommendedRecipeId=plan?.status==='planned'&&plan.selectionMode==='auto'?plan.recipeId:null;
  $('content').innerHTML=gameViews.food(mealView(now),preparationTiming(state,foodDraft,now),now);
  $('mealResult').classList.toggle('has-meal',Boolean(meal));
  syncSegment('.meal-timing');
  formDraft.remember();
}
function refreshFoodClock(){
  if(page==='food'&&!busy&&!actionPending&&canRefreshView()&&renderedFoodSlot!==mealWindow().key)formDraft.preserve(renderFood);
}
function syncMeal(now=new Date()){
  meal=materializeSingleMeal(catalog,state,state.mealPlanning,now);
  if(foodDraftPending&&foodDraft.forecastAt&&completedMealSlots(state).has(mealWindow(foodDraft.forecastAt).key)){
    foodDraftPending=false;
  }
  const plan=state.mealPlanning;
  if(!foodDraftPending&&plan?.kind==='single')Object.assign(foodDraft,{type:state.dishType,mealRecipe:mealRecipeChoice(plan),recipeLevel:state.settings.recipeLevels[plan.recipeId]||1,currentPlanId:plan.currentPlanId||'',avoidOtherRecipes:plan.avoidOtherRecipes,...savedPreparation(plan,now)});
}
function editMealDraft(values){
  Object.assign(foodDraft,values);
  foodDraftPending=true;
}
function editMealTime(forecastAt=null){
  if(!foodDraftPending&&state.mealPlanning?.status==='cooked')Object.assign(foodDraft,{mealRecipe:'auto',currentPlanId:''});
  editMealDraft({hours:null,forecastAt});
}
function refreshCookingTime(field,now){
  const timing=preparationTiming(state,foodDraft,now);
  const forecast=gameViews.foodTiming(timing,now),date=$('cookingTimeDate');
  if(field.value!==forecast.clock)field.value=forecast.clock;
  field.defaultValue=forecast.clock;
  date.textContent=forecast.date;
  document.querySelector('.cooking-time .help-popup').textContent=forecast.help;
  for(const choice of document.querySelectorAll('.meal-timing button')){
    choice.setAttribute('aria-pressed',String(choice.dataset.action==='prepare-'+forecast.slot+'-meal'));
  }
  syncSegment('.meal-timing',true);
  updatePotPreview();
  $('planMeal').textContent='规划'+forecast.mealLabel;
  document.querySelector('[data-choice-field="mealRecipe"]').outerHTML=gameViews.foodMealRecipe(forecast.mealLabel);
  $('capacityTotal').textContent=forecast.capacity;
  document.querySelector('.cooking-sheet>.team-supply').outerHTML=forecast.supply;
  formDraft.remember();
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
  const optionsAt=(s,at)=>({recipeId,selectionMode,currentPlanId:draft.currentPlanId||null,avoidOtherRecipes:draft.avoidOtherRecipes,suggested:draft.suggested,
    ...planningPreparation(catalog,s,request,at)});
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
  const {favorites,expert,areaBonus,basePot,goodCamp,goPlusEnabled,goPlusLevel,teamMode,energyMultiplier,collectionHours,recipeLevels,teamEventEffects}=settings;
  return JSON.stringify([s.dishType,s.currentTeam,s.profiles,favorites,expert,areaBonus,basePot,goodCamp,
    goPlusEnabled,goPlusEnabled?goPlusLevel:null,teamMode,energyMultiplier,collectionHours,recipeLevels,teamEventEffects]);
}
function renderTeam(slide=false){
  teamActivity=teamActivityFor(state);
  const settings=teamForecastSettings(state,teamActivity);
  updateTeamDish(settings);
  if(teamResult&&teamResultKey!==teamRecommendationKey(state,settings))teamResult=null;
  const members=state.currentTeam.map(id=>state.profiles.find(p=>p.id===id)).filter(Boolean);
  currentTeamReport=members.length||settings.goPlusEnabled?evaluateTeam(catalog,members,settings,teamType,teamTarget||null):null;
  $('content').innerHTML=gameViews.team(teamView());syncSegment('.recommend-modes',slide);formDraft.remember();
}
function refreshTeamActivity(){
  if(page==='team'&&!document.querySelector('#content dialog[open]')&&JSON.stringify(teamActivityFor(state))!==JSON.stringify(teamActivity))renderTeam();
}
function teamView(){
  return teamWorker?gameViews.teamLoading():gameViews.teamResults(teamResult,teamChoice,
    document.querySelector('.team-breakdown')?.open??!mobileLayout());
}
function renderBox(){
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
function planReadiness(plan){
  const target=Object.fromEntries(catalog.recipes.get(plan.recipeId).ingredients.map(x=>[x.id,x.quantity*plan.servings]));
  const result=waitForIngredients(target,state.inventory,currentForecast(catalog,state));
  if(result.ready)return '已备齐';const gaps=Object.entries(result.missing).map(([id,n])=>catalog.ingredients.get(id).name+' ×'+n).join('、');return '缺 '+gaps+(result.hours===null?' · 队伍暂无供给':' · 预计 '+result.hours+' 小时备齐');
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
  document.querySelectorAll('.tabs [role=tab][data-page]').forEach(x=>x.setAttribute('aria-selected',String(x.dataset.page===page)));
  $('content').dataset.page=page;
  renderShared();
  ({judge:renderJudge,food:renderFood,team:renderTeam,box:renderBox,islands:()=>{$('content').innerHTML=weekViews.page();}}[page])();
  syncSegment('.tabs',slide);
  formDraft.remember();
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
function refreshReservePlans(){
  syncMeal();$('reservePlanGrid').innerHTML=gameViews.reservePlanCards();$('mealResult').innerHTML=mealView();
  const count=state.plans.length+Object.values(state.minimum).filter(n=>n>0).length;
  $('reserveCount').textContent=count||'';
  $('mealResult').classList.toggle('has-meal',Boolean(meal));
  if(!state.plans.some(plan=>plan.id===foodDraft.currentPlanId))foodDraft.currentPlanId='';
  picturePicker.replace('currentPlan',[{id:'',name:'未指定'},...state.plans.filter(plan=>catalog.recipes.get(plan.recipeId).type===state.dishType).map(plan=>({id:plan.id,name:catalog.recipes.get(plan.recipeId).name+' ×'+plan.servings}))],foodDraft.currentPlanId);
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
    if(x.value==='')throw new Error('请填写数量；明确没有时填 0');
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
  if(formDraft.edited('currentPlan'))draftChanges.currentPlanId=val('currentPlan')||'';
  if(formDraft.edited('avoidRecipe'))draftChanges.avoidOtherRecipes=$('avoidRecipe').checked;
  if(Object.keys(settings).length)await mutate(s=>Object.assign(s.settings,settings));
  if(Object.keys(draftChanges).length)editMealDraft(draftChanges);
}
async function teamSettings(extra={}) {
  const edits=Array.from({length:5},(_,i)=>i).filter(i=>formDraft.edited('member'+i)).map(i=>[i,val('member'+i)||'']);
  locked=new Set([...document.querySelectorAll('[data-locked]:checked')].map(x=>x.dataset.locked));
  if(!edits.length&&!Object.keys(extra).length)return;
  await mutate(s=>{
    const slots=Array.from({length:5},(_,i)=>s.currentTeam[i]||'');for(const [i,id]of edits)slots[i]=id;
    s.currentTeam=slots.filter(Boolean);Object.assign(s.settings,extra);rememberIsland(s);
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
  else if(name==='team-mode'){await teamSettings({teamMode:target.dataset.value});teamResult=null;renderTeam(true);}
  else if(name==='judge'){draft=readProfile();judged=true;evalLevel=nullable('level')||30;renderJudge();revealTool($('gradePanel'));animateReveal($('gradePanel'));}
  else if(name==='eval'){draft=readProfile();judged=true;evalLevel=Number(target.dataset.level);renderJudge(true);document.querySelector('.grade-list [aria-pressed=true]')?.focus({preventScroll:true});}
  else if(name==='new-profile'){evolutionMaterialChecks.clear();draft=catalog.profile({speciesId:'9',level:1,skillLevel:1});profileBaseline=null;judged=false;page='judge';render();revealTool($('content'));}
  else if(name==='example'){
    draft=catalog.profile(await fetch('data/example.json').then(r=>r.json()));profileBaseline=null;judged=true;evalLevel=draft.level;page='judge';render();status('已载入你提供的水箭龟截图样例，尚未保存到盒子');
  }
  else if(name==='save-profile'){draft=readProfile();await persist(revision=>store.saveProfile(revision,draft,profileBaseline));draft=state.profiles.find(x=>x.id===draft.id)||state.profiles.at(-1);profileBaseline=structuredClone(draft);render();status(store instanceof AccountStore?'个体资料已保存到当前账号':'个体资料已保存到本机草稿，登录后可导入账号');}
  else if(name==='edit-profile'){evolutionMaterialChecks.clear();draft=structuredClone(state.profiles.find(x=>x.id===target.dataset.id));profileBaseline=structuredClone(draft);judged=true;evalLevel=draft.level||30;page='judge';render();revealTool($('content'));}
  else if(name==='manage-profile'){
    const profile=state.profiles.find(p=>p.id===target.dataset.id);
    if(!profile)return;
    $('managedPartner').innerHTML=monImage(profile,'')+'<strong>'+e(profileName(profile))+'</strong><small>Lv.'+(profile.level||'?')+'</small>';
    $('removePartner').dataset.id=profile.id;openGameDialog('partnerMenu',true);
  }
  else if(name==='remove-profile'){
    const profile=state.profiles.find(p=>p.id===target.dataset.id);
    if(!profile||!confirm('从存档盒子移出「'+profileName(profile)+'」？这不会操作游戏。'))return;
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
  else if(name==='save-minimum'){const minimum=countEdits('data-minimum');await mutate(s=>Object.assign(s.minimum,minimum));renderFood();status('自选预留已保存');}
  else if(name==='add-plan'){
    const recipeId=val('reserveRecipe'),servings=nullable('reserveServings');
    await mutate(s=>s.plans.push({id:crypto.randomUUID(),recipeId,servings}));$('reservePlanDialog').close();refreshReservePlans();
  }
  else if(name==='remove-plan'){await mutate(s=>s.plans=s.plans.filter(x=>x.id!==target.dataset.id));refreshReservePlans();}
  else if(name==='clear-reserves'){
    await mutate(s=>{s.minimum={};s.plans=[];});refreshReservePlans();document.querySelectorAll('[data-minimum]').forEach(field=>field.value='0');
    for(const saved of dialogSnapshots.get($('reserveDialog'))||[])if(saved.el.matches('[data-minimum]'))saved.value='0';
  }
  else if(['prepare-previous-meal','prepare-current-meal','prepare-next-meal'].includes(name)){
    const now=new Date();
    if(name==='prepare-previous-meal'){
      const previous=previousMealTime(state,now);
      if(!previous)throw new Error('上一餐已确认');
      editMealTime(previous);
    }else editMealTime(name==='prepare-next-meal'?nextMealPreparation(now,state.settings.mealHours,completedMealSlots(state),state).at:null);
    refreshCookingTime($('cookingTime'),now);
  }
  else if(name==='plan-meal'){
    const recipeId=state.mealPlanning?.status==='cooked'&&!foodDraftPending?'auto':foodDraft.mealRecipe;
    const label=target.textContent;
    target.innerHTML=loadingDots+'正在规划';
    try{await recommendMeal(recipeId);renderFood();revealTool($('mealResult'));}
    finally{if(target.isConnected)target.textContent=label;}
  }
  else if(name==='adjust-meal'){
    const plan=state.mealPlanning;
    await recommendMeal(plan.recipeId,plan.selectionMode,{...plan,...savedPreparation(plan),suggested:false});
    renderFood();status('用料已更新');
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
    renderFood();status('已记录这餐');
  }
  else if(name==='save-team'){await teamSettings();teamResult=null;renderTeam();status('当前队伍和本周条件已保存');}
  else if(name==='save-team-conditions'){await teamSettings();teamResult=null;renderTeam();status('本周条件已保存');}
  else if(name==='save-food-conditions'){await foodSettings();await ensureFoodMeal();renderFood();status('本餐条件已保存');}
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
    teamResultKey=teamRecommendationKey(state);status('推荐成员已设为插件中的当前队伍');renderTeam();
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
    renderPokemonBatch($('recognitionPreview'),{rows:recognition.items,catalog,photos:imageUrls,e,monImage,select,input,number,checkbox,notice,
      onSource:selectCaptureSource,onRegroup:regroupCapture,onApply:applyPokemonBatch,onDiscard:discardRecognition,onError:reportFailure});
    selectCaptureSource(sourceIndex);return;
  }
  if(recognition.kind==='pokemon') {
    $('recognitionPreview').innerHTML=notice(recognition.warnings)+'<div class="capture-recognized">'+monImage(recognition.profile,'')+
      '<div><strong>'+e(catalog.pokemon.get(recognition.profile.speciesId).name)+'</strong><p>在鉴定页核对后保存</p></div></div>';
  } else {
    const recipes=recognition.kind==='recipes',kind=recipes?'菜谱':'食材',field=recipes?'recognizedRecipe':'recognizedFood',records=recipes?catalog.recipes:catalog.ingredients;
    const reviewItems=[...recognition.items];
    if(!recipes)for(const food of records.values())reviewItems.push({id:food.id,rawName:food.name,quantity:0,unseen:true});
    const priority=x=>x.conflict||!x.id||x.quantity==null?0:x.quantity!==(state.inventory[x.id]||0)?1:2;
    const ordered=reviewItems.map((x,i)=>({x,i}));
    if(!recipes)ordered.sort((a,b)=>priority(a.x)-priority(b.x));
    const cards=ordered.map(({x,i})=>{
      const food=records.get(x.id),value=recipes?x.level:x.quantity;
      const identity=x.unseen?'<input type="hidden" id="'+field+i+'" value="'+e(x.id)+'">':select(field+i,'更改'+kind,[blank,...records.values()],x.id||'',{hidden:true});
      const editAction=x.unseen?'data-edit-quantity':'data-picker="'+field+i+'"';
      const editLabel=x.unseen?'修改'+x.rawName+'数量':'更改第 '+(i+1)+' 条'+kind;
      const editButton='<button type="button" class="icon-button quiet" '+editAction+' aria-label="'+e(editLabel)+'" title="'+e(editLabel)+'"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m16 3 5 5L9 20l-6 1 1-6Z M13 6l5 5"/></svg></button>';
      return '<article class="recognition-card'+(x.conflict||!x.id||value==null?' needs-review':'')+'" data-recognition-index="'+i+'"'+(x.unseen?' data-unseen-food="'+e(x.id)+'"':'')+'>'+identity+
        '<label class="recognition-selection"><input type="checkbox" data-recognized-include="'+i+'" checked aria-label="导入第 '+(i+1)+' 条：'+e(x.rawName)+'"><span class="recognition-ingredient">'+(food?image(food.image,'',''):'<span class="recognition-placeholder">?</span>')+'<strong>'+e(food?.name||x.rawName)+'</strong></span></label>'+
        (x.conflict||!x.id?'<p class="recognition-warning">'+e(x.rawName)+(x.conflict?' · 冲突':' · 待确认')+'</p>':'')+
        '<div class="recognition-edit-row"><label class="recognition-quantity'+(recipes?' recipe-import-level':'')+'"><span>'+(recipes?'Lv.':'数量')+'</span><input '+(recipes?'data-recognized-level':'data-recognized-quantity')+'="'+i+'" type="number" inputmode="numeric" min="'+(recipes?1:0)+'" max="'+(recipes?70:9999)+'" value="'+e(value)+'" aria-label="第 '+(i+1)+' 条 '+e(x.rawName)+(recipes?'等级':'数量')+'"></label>'+editButton+'</div></article>';
    }).join('');
    const importHint=recipes?'选中需要导入的菜谱，未选中的保留原等级。':'截图未出现的食材默认填 0。取消勾选可保留原库存。';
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
          if(!recipes)await inventoryUpdated();else await ensureFoodMeal();page='food';render();finishCapture();status(recipes?'菜谱等级已导入':'背包已更新');
        });
      }catch(error){reportFailure(error);}
    };
    $('discardRecognition').onclick=discardRecognition;
  }
}
function discardRecognition(){recognition=null;recognitionView();updateRecognizeButton();}
function finishCapture(){
  if(sharedBatchId)clearSharedCapture();
  discardRecognition();$('captureDialog').close();
}
function applyPokemonBatch(profiles){
  return perform(async()=>{
    await persist(revision=>store.applyPokemonBatch(revision,profiles,recognitionId));
    teamWorker?.terminate();teamWorker=null;teamResult=null;page='box';render();finishCapture();
    status('已导入 '+profiles.length+' 只宝可梦');
  }).catch(reportFailure);
}
const captureLimits=kind=>['auto','pokemon-batch'].includes(kind)?SHARE_LIMITS:CAPTURE_LIMITS;
function updateCaptureHelp(){
  const kind=val('captureKind'),limits=captureLimits(kind);
  const detail={inventory:'上传食材背包页，可用多张补全。',recipes:'上传菜谱列表或详情页，识别菜名和 Lv. 等级。',pokemon:'可以用多张截图补齐同一只宝可梦的资料。','pokemon-batch':'可一起选择多只宝可梦的详情截图。同一只的上下页尽量相邻，校对时可以调整截图。',auto:'分享背包、菜谱或宝可梦详情截图。'}[kind];
  $('captureHelp').innerHTML='<span>最多 '+limits.images+' 张 · PNG / JPEG</span>'+help(detail+' 单张最多 5 MiB，合计最多 '+limits.totalBytes/1048576+' MiB。','截图要求');
}
function updateRecognizeButton(){
  const batch=recognition?.kind==='pokemon-batch',control=$('recognize');
  control.hidden=batch&&!recognition.items.some(row=>!row.profile);
  control.disabled=!aiStatus.canRecognize||!files.length||busy;
  control.textContent=busy?'识别中…':batch?'重试待识别':recognition?'重新识别':'开始识别';
}
function captureProgress(message='',busyState=true){
  const progress=$('captureProgress');
  progress.classList.toggle('capture-progress-note',!busyState);
  $('captureProgressText').textContent=message;progress.hidden=!message;
}
const loginReturnUrl=()=>'/login?redirect_uri='+encodeURIComponent(location.pathname+location.search);
function clearSharedCapture(){
  const id=sharedBatchId;sharedBatchId=null;$('shareCaptureKinds').hidden=true;
  const url=new URL(location.href);url.searchParams.delete('share');url.searchParams.delete('share_error');history.replaceState(history.state,'',url);
  $('archiveLogin').href=loginReturnUrl();const login=$('aiStatus').querySelector('a[href^="/login?"]');if(login)login.href=loginReturnUrl();
  if(id)dropSharedBatch(id).catch(()=>{});
}
function setCaptureFiles(incoming,kind=val('captureKind')){
  validateCaptureFiles(incoming,captureLimits(kind));
  if(incoming.some(x=>!['image/png','image/jpeg'].includes(x.type)))throw new Error('请选择 PNG / JPEG 图片');
  files=[...incoming];discardRecognition();captureProgress();$('captureSourceDialog').close();
  imageUrls.forEach(URL.revokeObjectURL);imageUrls=[];$('imagePreviews').innerHTML='';
  for(const [index,file] of files.entries()){
    const url=URL.createObjectURL(file);imageUrls.push(url);const control=document.createElement('button');control.type='button';control.dataset.viewCapture=index;control.setAttribute('aria-label','查看原始截图 '+(index+1)+'：'+file.name);control.setAttribute('aria-pressed','false');
    const img=document.createElement('img');img.src=url;img.alt='';control.append(img);$('imagePreviews').append(control);
  }
  $('captureOriginal').hidden=false;$('captureReviewLayout').classList.add('has-original');selectCaptureSource(0);updateRecognizeButton();
}
async function resumeSharedCapture(aiReady){
  const params=new URLSearchParams(location.search),id=params.get('share'),error=params.get('share_error');
  if(error){clearSharedCapture();status({images:'分享的图片格式、张数或大小不符合要求，请重新选择截图',size:'分享图片合计不能超过 50 MiB',storage:'手机暂存空间不足，请手动选择截图',receive:'分享接收失败，请打开眠岛后重新分享'}[error]||'分享接收失败，请重新分享',true);return;}
  if(!id)return;
  try{
    const batch=await readSharedBatch(id);
    if(!batch)throw new Error('分享图片已过期或不在当前浏览器，请重新分享');
    const kind=SHARE_KINDS.includes(batch.kind)?batch.kind:'auto';
    sharedBatchId=id;setCaptureFiles(batch.files,'auto');openCapture(kind,{keepFiles:true});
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
  const changed=val('captureKind')!==kind,preserve=keepFiles||Boolean(sharedBatchId&&files.length);
  if(!preserve&&(changed||!recognition)){
    recognition=null;files=[];imageUrls.forEach(URL.revokeObjectURL);imageUrls=[];
    $('captureFiles').value='';$('imagePreviews').innerHTML='';$('captureOriginal').hidden=true;$('captureReviewLayout').classList.remove('has-original');recognitionView();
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
const capturePictures=indices=>indices.map(index=>({index,file:files[index]}));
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
    recognition=await recognizeCapture(catalog,kind,capturePictures(files.map((_,i)=>i)),{request,progress:showCaptureCount});
    recognitionId=crypto.randomUUID();
  }
  if(kind==='auto')updateCaptureKind(recognition.kind);
  if(recognition.kind==='pokemon'){
    if(sharedBatchId)clearSharedCapture();
    draft=recognition.profile;profileBaseline=null;judged=false;page='judge';render();$('captureDialog').close();
  }
  recognitionView();
  if(recognition.kind!=='pokemon-batch')status(recognition.kind==='pokemon'?'识别完成，核对后保存':'识别完成，核对后导入');
}
function runCapture(work=recognize){
  if(!files.length||!aiStatus.canRecognize)return;
  return perform(async()=>{
    busy=true;updateRecognizeButton();captureProgress('正在读取截图');
    try{await work();captureProgress();}
    catch(error){if(error.code==='capture-kind')captureProgress(error.message,false);else{captureProgress();reportFailure(error);}}
    finally{busy=false;}
  }).finally(updateRecognizeButton);
}
function regroupCapture(indices){
  try{validateCaptureFiles(indices.map(index=>files[index]));}catch(error){reportFailure(error);return;}
  return runCapture(async()=>{
    const {unchanged,changed}=regroupPokemonBatch(recognition.items,indices),request=await captureRequest();
    const rows=[...unchanged];
    for(const group of changed)rows.push(await recognizePokemonGroup(catalog,capturePictures(group),request));
    recognition.items=rows.sort(batchOrder);recognitionView();selectCaptureSource(indices[0]);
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
function updatePotPreview(){
  if(!$('potPreview'))return;
  const sunday=mealWindow(preparationTiming(state,foodDraft).at).sunday;
  $('potSunday').hidden=!sunday;
  try{$('potPreview').textContent=potCapacity({basePot:nullable('basePot'),actualPot:nullable('actualPot'),skillBonus:nullable('skillBonus')||0,eventPotBonus:nullable('eventPotBonus')||0,sunday,goodCamp:state.settings.goodCamp}).total+' 个锅位';}
  catch{$('potPreview').textContent='请检查容量';}
}
function enrichChoices(field,items) {
  const labels={speed:'帮忙速度',ingredient:'食材几率',skill:'技能几率',energy:'活力回复',exp:'经验获得'};
  return items.map(raw=>{
    const item={...raw},key=String(item.id);
    const mon=['species','batchSpecies'].includes(field)?catalog.pokemon.get(key):null;
    const owned=/^member\d/.test(field)?state.profiles.find(p=>p.id===key):null;
    const plan=field==='currentPlan'?state.plans.find(p=>p.id===key):null;
    const recipe=catalog.recipes.get(plan?.recipeId||key)||(key.startsWith('mixed-')?mixedRecipe(key.slice(6)):null);
    if(mon){item.specialty={kind:mon.specialty,label:SPECIALTY_LABELS[mon.specialty]||'复合',icon:SPECIALTY_ICONS[mon.specialty]};item.image=field==='species'&&draft.shiny?(mon.shinyImage||mon.image):mon.image;item.symbol='?';item.hint='No.'+String(mon.dex).padStart(3,'0')+(!mon.image?' · 暂无图片':'');item.search=mon.dex+' '+mon.key;item.kind='pokemon-option';}
    else if(owned){const sp=catalog.pokemon.get(owned.speciesId);item.name=owned.nickname||sp.name;item.image=owned.shiny?sp.shinyImage:sp.image;item.hint='Lv.'+(owned.level||'?')+' · '+sp.name;item.partnerMeta={level:'Lv.'+(owned.level||'?')};item.aliases=sp.aliases;
      item.disabled=Array.from({length:5},(_,i)=>'member'+i).some(id=>id!==field&&val(id)===key);item.kind='pokemon-option';}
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
    else if(key==='auto'||field==='targetRecipe'||field==='currentPlan'){item.image=mixedRecipe(state.dishType).image;}
    return item;
  });
}
function openGameDialog(id,fromAction=false) {
  const dialog=$(id);if((actionPending&&!fromAction)||!dialog||dialog.open)return;
  if(id==='foodConditions'){
    $('mealTargetField').hidden=!['balanced','target'].includes(val('mealStrategy'));
    updatePotPreview();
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
      if(JSON.stringify(next)!==JSON.stringify(draft)){draft=next;judged=false;renderJudge();}
    }
    else if(dialog.id==='teamLocks'){
      locked=new Set([...document.querySelectorAll('[data-locked]:checked')].map(x=>x.dataset.locked));
      teamWorker?.terminate();teamWorker=null;teamResult=null;if(page==='team')renderTeam();
    }
    else if(dialog.id==='teamGoals'){teamTarget=val('targetRecipe')||'';teamResult=null;renderTeam();}
    else if(dialog.id==='weekDialog'){renderShared();$('weekSummary').querySelector('button')?.focus();}
    else if(!['captureDialog','captureSourceDialog','archiveTools','calendarDetails','calendarAdmin'].includes(dialog.id)){
      for(const saved of dialogSnapshots.get(dialog)||[]){if(saved.el.type==='checkbox')saved.el.checked=saved.checked;else if(saved.id&&picturePicker?.fields.has(saved.id))picturePicker.refresh(saved.id,saved.value);else saved.el.value=saved.value;}
      if(page==='food'&&$('currentPlan'))Object.assign(foodDraft,{currentPlanId:val('currentPlan')||'',avoidOtherRecipes:$('avoidRecipe').checked});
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
  boxFilters={specialties:data.getAll('specialty'),berries:data.getAll('berry'),ingredients:data.getAll('ingredient'),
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
  else throw new Error('账号存档未能读取，请稍后重试；原存档不会被覆盖');
  state=store.load();draft=catalog.profile({speciesId:'9',level:1,skillLevel:1});
  picturePicker=new PicturePicker(enrichChoices);
  const viewContext={e,image,monImage,select,number,countInput,input,checkbox,button,recipeChoices,capacityForm,fmt,help,planReadiness,evolutionMaterials,
    read:()=>({catalog,state,draft,locked,foodDraft,recommendedRecipeId,currentTeamReport,teamActivity,teamTarget,teamType,hasTeamResult:Boolean(teamResult?.teams.length),boxSearch,boxFilters})};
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
      else if(result.status==='stale')status('公告同步暂未完成，已保留现有日历',true);
      else if(result.status==='refreshing')status('公告仍在同步，稍后刷新页面即可查看',false,'info');
      else status('日历已刷新');
    }catch(error){status(error.message||'公告同步失败，请重试',true);}
    finally{control.disabled=false;label.textContent='同步公告';control.removeAttribute('aria-busy');}
  };
  render();await restoreSavedPlanning();updateCaptureHelp();
  const aiReady=loadAiStatus().then(()=>{if(aiStatus.administrator&&new URLSearchParams(location.search).get('manage')==='calendar')calendarAdmin.open();});
  $('backupHelp').innerHTML=help('包含宝可梦、食材背包、自选预留、菜谱等级、队伍、本周条件、各岛设置和固定的本餐方案。恢复备份会替换当前存档，导入前会再次确认。','备份范围');
  const tabResizeObserver=new ResizeObserver(()=>['.tabs','.grade-list','.recommend-modes','.meal-timing','#shareCaptureKinds','#pokemonCaptureModes'].forEach(selector=>syncSegment(selector)));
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
    const pot=event.target.closest('[data-pot-add]');if(pot&&!actionPending){$('skillBonus').value=Math.min(200,Math.max(0,Number($('skillBonus').value||0)+Number(pot.dataset.potAdd)));$('actualPot').value='';updatePotPreview();return;}
    const reset=event.target.closest('[data-pot-reset]');if(reset&&!actionPending){$('skillBonus').value=0;$('actualPot').value='';updatePotPreview();return;}
    const step=event.target.closest('[data-step]');if(step&&!actionPending){const field=$(step.dataset.step),amount=Number(field.step)||1;field.value=String(Math.max(Number(field.min),Math.min(Number(field.max),Number((Number(field.value||0)+Number(step.dataset.direction)*amount).toFixed(2)))));field.dispatchEvent(new Event('change',{bubbles:true}));return;}
    const open=event.target.closest('[data-dialog]');if(open){openGameDialog(open.dataset.dialog);return;}
    const close=event.target.closest('[data-dialog-close]');if(close){close.closest('dialog')?.close();return;}
    const source=event.target.closest('[data-view-capture]');if(source){selectCaptureSource(Number(source.dataset.viewCapture));return;}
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
        const changed=page!==target.dataset.page;
        if(page==='judge')draft=readProfile();document.querySelectorAll('dialog[open]').forEach(dialog=>dialog.close());page=target.dataset.page;
        if(page==='food'){
          if(changed&&!foodDraftPending){foodDraft.hours=null;foodDraft.forecastAt=null;}
          foodDraft.type=state.dishType;
          if(foodDraft.mealRecipe!=='auto'&&getRecipe(catalog,foodDraft.mealRecipe)?.type!==foodDraft.type){foodDraft.mealRecipe='auto';foodDraft.recipeLevel=1;}
          await perform(()=>ensureFoodMeal());
        }
        if(page==='team')updateTeamDish();
        render(changed);status('');
        if(changed&&$('content').getBoundingClientRect().top<0)revealTool($('content'),true);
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
        if(event.target.value==='')throw new Error('请填写营地加成，范围为 0–200');
        const field=event.target,focused=document.activeElement===field;
        const id=event.target.dataset.islandBonus,areaBonus=Number(event.target.value),island=islandById(id);
        await perform(()=>mutate(s=>{s.islands[id]={areaBonus,favorites:island.random?s.islands[id]?.favorites||[]:[...island.berries],currentTeam:s.islands[id]?.currentTeam||[]};if(id===s.islandId)s.settings.areaBonus=areaBonus;rememberIsland(s);}));
        field.closest('.island-entry').querySelector('.bonus-trigger b').textContent='+'+areaBonus+'%';
        meal=null;teamResult=null;renderShared();if(focused&&field.isConnected)field.focus();status('营地加成已保存');
      } else if(/^member\d$/.test(event.target.id)){
        await perform(()=>teamSettings());teamResult=null;renderTeam();
      } else if(['goPlusEnabled','goPlusLevel'].includes(event.target.id)){
        const enabled=$('goPlusEnabled').checked,level=nullable('goPlusLevel')??state.settings.goPlusLevel;
        teamWorker?.terminate();teamWorker=null;
        await perform(()=>mutate(s=>{s.settings.goPlusEnabled=enabled;s.settings.goPlusLevel=level;}));
        teamResult=null;renderTeam();
      } else if(event.target.matches('[data-evolution-materials]')){
        const id=event.target.dataset.evolutionMaterials,checks=new Set(evolutionMaterials());
        if(event.target.checked)checks.add(id);else checks.delete(id);evolutionMaterialChecks.set(evolutionMaterialKey(),checks);
        const dialog=$('evolutionDialog'),wasOpen=dialog?.open,scroll=dialog?.querySelector('.dialog-body')?.scrollTop??0;
        renderJudge();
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
        $('mealTargetField').hidden=!['balanced','target'].includes(event.target.value);
      } else if(['basePot','actualPot','skillBonus','eventPotBonus'].includes(event.target.id)){
        if(event.target.id!=='actualPot')$('actualPot').value='';updatePotPreview();
      } else if(page==='judge'&&(['level','skillLevel','nature','ribbon'].includes(event.target.id)||/^(sub|ing)\d$/.test(event.target.id))){
        draft=readProfile();judged=false;renderJudge();
      } else if(event.target.id==='species'){
        const id=val('species'),s=catalog.pokemon.get(id),old=readProfileForSpecies();
        draft=catalog.profile({...old,speciesId:id,id:null,ingredients:old.ingredients.map((x,i)=>s.ingredientOptions[i].some(y=>y.id===x)?x:null)});
        judged=false;renderJudge();
      } else if(event.target.id==='dishType'){
        const type=val('dishType');await perform(async()=>{await mutate(s=>s.dishType=type);Object.assign(foodDraft,{type,mealRecipe:'auto',recipeLevel:1,currentPlanId:''});await ensureFoodMeal();renderFood();});
      } else if(event.target.id==='teamType'){
        teamType=val('teamType');teamTarget='';teamResult=null;$('teamResults').innerHTML=teamView();picturePicker.replace('targetRecipe',[{id:'',name:'按食材供给推荐'},...recipeChoices(teamType,false)],'');
      } else if(event.target.id==='mealRecipe'){
        editMealDraft({mealRecipe:val('mealRecipe'),currentPlanId:''});
        picturePicker.refresh('currentPlan','');
      } else if(event.target.id==='currentRecipeLevel'){
        const level=nullable('currentRecipeLevel'),recipeId=meal?.recipe.id;
        if(catalog.recipes.has(recipeId)){try{await perform(async()=>{await mutate(s=>s.settings.recipeLevels[recipeId]=level);renderFood();});}catch(error){if($('currentRecipeLevel'))$('currentRecipeLevel').value=state.settings.recipeLevels[recipeId]||1;throw error;}}
      } else if(event.target.id==='targetRecipe'){teamTarget=val('targetRecipe');teamWorker?.terminate();teamWorker=null;
      } else if(event.target.matches('[data-eligible]')){
        const id=event.target.dataset.eligible,value=event.target.checked;
        try{await perform(()=>mutate(s=>{s.profiles.find(x=>x.id===id).eligible=value;}));if(!value)locked.delete(id);teamResult=null;}
        catch(error){event.target.checked=!value;throw error;}
      }
    }catch(error){reportFailure(error);}
  });
  $('chooseCapture').onclick=()=>$('captureFiles').click();
  $('captureFiles').onchange=()=>{
    const selected=[...$('captureFiles').files];if(!selected.length)return;
    try{setCaptureFiles(selected);if(sharedBatchId)clearSharedCapture();}catch(error){status(error.message,true);}finally{$('captureFiles').value='';}
  };
  $('enlargeCapture').onclick=openCaptureSource;
  $('captureSourceImage').onload=sizeCaptureSource;
  $('capturePrevious').onclick=()=>selectCaptureSource(sourceIndex-1);$('captureNext').onclick=()=>selectCaptureSource(sourceIndex+1);
  $('captureZoomIn').onclick=()=>{sourceZoom=Math.min(8,sourceZoom*1.25);sizeCaptureSource();};
  $('captureZoomOut').onclick=()=>{sourceZoom=Math.max(.5,sourceZoom/1.25);sizeCaptureSource();};
  $('captureFit').onclick=()=>{sourceZoom=1;sizeCaptureSource();};
  $('captureActual').onclick=()=>{sourceZoom=$('captureSourceImage').naturalWidth/Math.max(1,Math.min($('captureSourceImage').naturalWidth,$('captureSourceViewport').clientWidth-32));sizeCaptureSource();};
  window.addEventListener('resize',sizeCaptureSource);
  $('captureSourceDialog').addEventListener('keydown',event=>{
    const action={ArrowLeft:'capturePrevious',ArrowRight:'captureNext','+':'captureZoomIn','-':'captureZoomOut'}[event.key];
    if(action){event.preventDefault();if(!$(action).disabled)$(action).click();}
  });
  $('recognize').onclick=()=>runCapture();
  $('refreshArchive').onclick=()=>perform(async()=>{
    await archiveSync?.pull(true);
  }).catch(error=>reportFailure(error));
  $('migrateArchive').onclick=()=>perform(async()=>{
    const local=guestStore.load();if(!confirm('用本机草稿替换 '+store.accountName+' 的账号存档？原账号存档可先导出备份；本机草稿仍会保留。'))return;state=await store.importBackup(state.revision,local);meal=null;teamResult=null;await restoreSavedPlanning();render();status('本机草稿已导入当前账号');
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
    if(store.key&&event.key===store.key){try{state=store.load();meal=null;teamResult=null;await restoreSavedPlanning();render();status('本机草稿已从另一个页面更新');}catch(error){reportFailure(error);}}
  });
  setupInstall(message=>status(message,true));$('archiveLogin').href=loginReturnUrl();await resumeSharedCapture(aiReady);
}
document.addEventListener('error',event=>{if(event.target instanceof HTMLImageElement)event.target.hidden=true;},true);
boot().catch(error=>{
  reportFailure(error);
  $('content').innerHTML='<div class="game-panel game-state game-state-error"><strong>资料载入失败</strong><button type="button" class="primary" id="retryBoot">重新载入</button></div>';
  $('retryBoot').onclick=()=>location.reload();
});
