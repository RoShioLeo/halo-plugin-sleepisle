import { integer } from './catalog.js';
import { consumeReservation,DEFAULT_BASE_POT,getRecipe } from './food.js';
import { completedMealSlots,localMealSlot,mealWindow } from './meal-planner.js';
import { materializeSingleMeal,sameCounts } from './single-meal.js';
import { mergeProfileEdits } from './profile-edits.js';
import { MAX_PLANNED_MEAL_USES,preparationHours,rebasePreparation } from './preparation.js';
import { ISLANDS,islandById,rememberIsland,weekKey } from './week.js';
import {refreshMealSelection} from './meal-selection.js';
import {MEAL_STRATEGIES} from './meal-strategy.js';
export const STORAGE_KEY='lemonslice-sleepisle-v1';
export function initialState() {
  return {schemaVersion:1,panelOverridesVersion:1,revision:0,profiles:[],inventory:{},inventoryRecordedAt:null,plans:[],minimum:{},currentTeam:[],islandId:'greengrass',islands:{},week:{key:weekKey(),expertBonus:'berry'},
    settings:{basePot:DEFAULT_BASE_POT,actualPot:null,skillBonus:0,eventPotBonus:0,sunday:false,goodCamp:false,areaBonus:0,energyMultiplier:1.8,collectionHours:3,threshold:80,recipeLevels:{},teamMode:'balanced',mealHours:[8,12,18],goPlusEnabled:false,goPlusLevel:1,mealStrategy:'balanced',mealTargetId:null},
    favorites:[],dishType:'curry',appliedImports:[],meals:[],completedMeal:null,mealPlanning:null,plannedMealUses:[]};
}
function recordedTime(value,label='餐次标记') {
  if(value==null)return null;
  if(typeof value!=='string'||!Number.isFinite(Date.parse(value))||new Date(value).toISOString()!==value)throw new Error(label+'无效');
  return value;
}
function validatePlannedMealUses(catalog,uses=[]){
  if(!Array.isArray(uses)||uses.length>MAX_PLANNED_MEAL_USES)throw new Error('前餐计划格式无效');
  const slots=new Set();
  return uses.map(use=>{
    const slot=recordedTime(use?.slot),at=recordedTime(use?.at,'料理时间');
    if(!slot||!at||at<slot||slots.has(slot))throw new Error('前餐计划时间无效');
    slots.add(slot);
    const currentPlanId=use.currentPlanId??null;
    if(currentPlanId!==null&&(typeof currentPlanId!=='string'||!currentPlanId.length||currentPlanId.length>100))throw new Error('前餐预留编号无效');
    if(!use.used||typeof use.used!=='object'||Array.isArray(use.used)||!Object.keys(use.used).length||Object.keys(use.used).length>20)throw new Error('前餐用料格式无效');
    const used=Object.fromEntries(Object.entries(use.used).map(([id,n])=>{
      if(!catalog.ingredients.has(id))throw new Error('前餐计划包含未知食材');
      return [id,integer(n,1,9999,'前餐用料')];
    }));
    return {slot,at,used,currentPlanId};
  });
}
function validatePlanning(catalog,plan) {
  if(plan==null)return null;
  if(typeof plan!=='object'||Array.isArray(plan)||typeof plan.createdAt!=='string'||!Number.isFinite(Date.parse(plan.createdAt)))throw new Error('已保存规划格式无效');
  if(plan.kind==='single'){
    const recipe=getRecipe(catalog,plan.recipeId);
    if(!recipe||typeof plan.id!=='string'||!plan.id.length||plan.id.length>100||!['planned','cooked'].includes(plan.status))throw new Error('已保存单餐格式无效');
    if(typeof plan.avoidOtherRecipes!=='boolean'||plan.currentPlanId!=null&&(typeof plan.currentPlanId!=='string'||plan.currentPlanId.length>100))throw new Error('已保存单餐条件无效');
    if(!plan.used||typeof plan.used!=='object'||Array.isArray(plan.used)||Object.keys(plan.used).length>20)throw new Error('已保存用料格式无效');
    const used={};for(const [id,n]of Object.entries(plan.used)){if(!catalog.ingredients.has(id))throw new Error('已保存用料包含未知食材');if(n)used[id]=integer(n,0,9999,'已保存用料');else integer(n,0,9999,'已保存用料');}
    if(recipe.ingredients.some(x=>(used[x.id]||0)<x.quantity))throw new Error('已保存用料缺少主料');
    const capacity=integer(plan.capacity,1,5000,'已保存锅容量');
    if(Object.values(used).reduce((a,n)=>a+n,0)>capacity&&plan.status==='cooked')throw new Error('已做料理用料超出容量');
    const slot=recordedTime(plan.slot);if(!slot)throw new Error('已保存餐次无效');
    const forecastAt=recordedTime(plan.forecastAt,'备餐时间');
    const previousAt=recordedTime(plan.previousAt,'上一餐时间');
    if(previousAt&&(forecastAt||plan.hours!==0||previousAt<slot||Date.parse(previousAt)-Date.parse(slot)>=11*3600000||
      Date.parse(previousAt)>Date.parse(plan.createdAt)||Date.parse(plan.createdAt)-Date.parse(slot)>24*3600000))throw new Error('上一餐时间无效');
    if(Object.hasOwn(plan,'selectionMode')&&!['auto','manual'].includes(plan.selectionMode))throw new Error('选菜模式无效');
    if(Object.hasOwn(plan,'manualPreparation')&&typeof plan.manualPreparation!=='boolean')throw new Error('备餐方式无效');
    if(Object.hasOwn(plan,'suggested')&&typeof plan.suggested!=='boolean')throw new Error('料理建议格式无效');
    if(forecastAt&&(Date.parse(forecastAt)<Date.parse(plan.createdAt)||Date.parse(forecastAt)-Date.parse(plan.createdAt)>168*3600000))throw new Error('备餐时间无效');
    return {kind:'single',id:plan.id,createdAt:plan.createdAt,slot,recipeId:recipe.id,
      ...(Object.hasOwn(plan,'slotOffset')?{slotOffset:integer(plan.slotOffset,-840,840,'餐次时区')}:{}),
      currentPlanId:plan.currentPlanId||null,avoidOtherRecipes:plan.avoidOtherRecipes,hours:preparationHours(plan.hours),status:plan.status,used,
      recipeLevel:integer(plan.recipeLevel,1,70,'菜谱等级'),capacity,strength:integer(plan.strength,0,Number.MAX_SAFE_INTEGER,'料理收益'),
      ...(plan.selectionMode?{selectionMode:plan.selectionMode}:{}),...(forecastAt?{forecastAt}:{}),...(previousAt?{previousAt}:{}),
      ...(plan.manualPreparation?{manualPreparation:true}:{}),...(plan.suggested?{suggested:true}:{})};
  }
  if(plan.kind!=null)throw new Error('已保存规划类型无效');
  if(plan.recipeId!=='auto'&&!catalog.recipes.has(plan.recipeId)&&!['mixed-curry','mixed-salad','mixed-dessert'].includes(plan.recipeId))throw new Error('已保存规划的料理无效');
  if(plan.currentPlanId!=null&&(typeof plan.currentPlanId!=='string'||plan.currentPlanId.length>100))throw new Error('已保存规划的预留计划无效');
  if(typeof plan.avoidOtherRecipes!=='boolean'||!Array.isArray(plan.times)||plan.times.length!==3)throw new Error('已保存规划格式无效');
  const times=plan.times.map((t,i)=>{
    if(!t||typeof t.at!=='string'||!Number.isFinite(Date.parse(t.at))||!Number.isFinite(t.hours)||t.hours<0||t.hours>216||Math.abs((Date.parse(t.at)-Date.parse(plan.createdAt))/3600000-t.hours)>1e-7||(i&&t.hours<=plan.times[i-1].hours))throw new Error('已保存规划的时间无效');
    const slot=recordedTime(t.slot);if(!slot||Date.parse(t.at)<Date.parse(slot)||Date.parse(t.at)-Date.parse(slot)>=10*3600000||!['早餐','午餐','晚餐'].includes(t.label)||typeof t.sunday!=='boolean'||typeof t.weekChanged!=='boolean')throw new Error('已保存规划的餐次无效');
    return {hours:t.hours,at:t.at,slot,label:t.label,sunday:t.sunday,weekChanged:t.weekChanged};
  });
  if(new Set(times.map(t=>t.slot)).size!==3)throw new Error('已保存规划的餐次重复');
  return {createdAt:plan.createdAt,recipeId:plan.recipeId,currentPlanId:plan.currentPlanId||null,avoidOtherRecipes:plan.avoidOtherRecipes,hours:integer(plan.hours,0,168,'备料时间'),times};
}
// Legacy multi-meal forecasts depend on all inputs. Single meals stay selected.
export function planningContext(s) {
  const {threshold,teamMode,...settings}=s.settings;
  return JSON.stringify({inventory:s.inventory,minimum:s.minimum,plans:s.plans,settings,dishType:s.dishType,completedMeal:s.completedMeal,
    islandId:s.islandId,week:s.week,favorites:s.favorites,currentTeam:s.currentTeam,profiles:s.currentTeam.map(id=>s.profiles.find(p=>p.id===id))});
}
export function invalidateMealPlanning(before,next,catalog) {
  if(before.dishType!==next.dishType)next.plannedMealUses=[];
  if(next.mealPlanning?.kind==='single'){
    const plan=next.mealPlanning;
    if(plan.id===before.mealPlanning?.id&&(before.inventoryRecordedAt!==next.inventoryRecordedAt||!sameCounts(before.inventory,next.inventory)))rebasePreparation(next);
    if(plan.currentPlanId&&!next.plans.some(p=>p.id===plan.currentPlanId))plan.currentPlanId=null;
    if(plan.status==='planned'&&before.dishType!==next.dishType)next.mealPlanning=null;
    if(catalog)refreshMealSelection(catalog,before,next);
    return;
  }
  if(JSON.stringify(before.mealPlanning)===JSON.stringify(next.mealPlanning)&&planningContext(before)!==planningContext(next))next.mealPlanning=null;
}
export function validateState(catalog,input) {
  if(input?.schemaVersion!==1)throw new Error('备份格式或版本不受支持');
  const next=initialState();
  // Old imports copied both screenshot fields into permanent overrides. Reset
  // them on read; the next normal save records the migration with the archive.
  const legacyPanels=!Object.hasOwn(input,'panelOverridesVersion');
  if(!legacyPanels&&input.panelOverridesVersion!==next.panelOverridesVersion)throw new Error('面板数据版本不受支持');
  next.revision=Number.isSafeInteger(input.revision)&&input.revision>=0?input.revision:0;
  if(!Array.isArray(input.profiles)||input.profiles.length>500)throw new Error('宝可梦数量超出限制');
  next.profiles=input.profiles.map(x=>{
    const p=catalog.profile(x);
    if(typeof p.id!=='string'||p.id.length>100)throw new Error('个体编号无效');
    if(legacyPanels){p.carry=null;p.observedFrequency=null;}
    return p;
  });
  if(new Set(next.profiles.map(x=>x.id)).size!==next.profiles.length)throw new Error('个体编号重复');
  for(const [id,n]of Object.entries(input.inventory||{})) {
    if(!catalog.ingredients.has(id))throw new Error('库存包含未知食材');
    next.inventory[id]=integer(n,0,9999,'库存数量');
  }
  next.inventoryRecordedAt=recordedTime(input.inventoryRecordedAt,'背包记录时间');
  for(const [id,n]of Object.entries(input.minimum||{})) {
    if(!catalog.ingredients.has(id))throw new Error('预留包含未知食材');
    next.minimum[id]=integer(n,0,9999,'预留数量');
  }
  next.plans=(input.plans||[]).map(x=>{
    if(!catalog.recipes.has(x.recipeId)||typeof x.id!=='string')throw new Error('预留菜谱无效');
    return {id:x.id.slice(0,100),recipeId:x.recipeId,servings:integer(x.servings,1,21,'预留份数')};
  });
  if(next.plans.length>30)throw new Error('预留计划过多');
  if(new Set(next.plans.map(x=>x.id)).size!==next.plans.length)throw new Error('预留计划编号重复');
  next.currentTeam=(input.currentTeam||[]).filter(id=>next.profiles.some(x=>x.id===id));
  if(next.currentTeam.length>5||new Set(next.currentTeam).size!==next.currentTeam.length)throw new Error('当前队伍位置重复或超过五只');
  const s=input.settings||{};
  next.settings={basePot:integer(s.basePot??DEFAULT_BASE_POT,1,1000,'基础锅容量'),actualPot:s.actualPot==null||s.actualPot===''?null:integer(s.actualPot,1,2000,'实际锅容量'),
    skillBonus:integer(s.skillBonus??0,0,200,'技能扩容'),eventPotBonus:integer(s.eventPotBonus??0,0,1000,'活动扩容'),
    sunday:Boolean(s.sunday),goodCamp:Boolean(s.goodCamp),areaBonus:integer(s.areaBonus??0,0,200,'营地加成'),
    energyMultiplier:Number(s.energyMultiplier??1.8),collectionHours:Number(s.collectionHours??3),
    threshold:integer(s.threshold??80,0,100,'留用线'),recipeLevels:{},teamMode:'balanced'};
  if(Object.hasOwn(s,'goPlusEnabled')&&typeof s.goPlusEnabled!=='boolean')throw new Error('GO Plus+ 开关无效');
  if(Object.hasOwn(s,'goPlusLevel')&&typeof s.goPlusLevel!=='number')throw new Error('GO Plus+ 友好度无效');
  next.settings.goPlusEnabled=s.goPlusEnabled??false;next.settings.goPlusLevel=integer(s.goPlusLevel??1,1,20,'GO Plus+ 友好度');
  if(Object.hasOwn(s,'mealStrategy')&&(typeof s.mealStrategy!=='string'||!Object.hasOwn(MEAL_STRATEGIES,s.mealStrategy)))throw new Error('料理规划策略无效');
  if(s.mealTargetId!=null&&!catalog.recipes.has(s.mealTargetId))throw new Error('目标菜谱无效');
  next.settings.mealStrategy=s.mealStrategy??'balanced';next.settings.mealTargetId=s.mealTargetId??null;
  // Older account, guest and backup data may still contain a single-source preference.
  if(s.teamMode&&!['balanced','berries','ingredients'].includes(s.teamMode))throw new Error('推荐方向无效');
  if(s.mealHours&&!Array.isArray(s.mealHours))throw new Error('用餐时间格式无效');
  next.settings.mealHours=(s.mealHours||[8,12,18]).map(n=>integer(n,0,23,'用餐时间'));
  if(next.settings.mealHours.length!==3||new Set(next.settings.mealHours).size!==3)throw new Error('请设置三个不同的用餐小时');
  if(!(next.settings.energyMultiplier>=1&&next.settings.energyMultiplier<=1/0.45+0.001)||!(next.settings.collectionHours>=0.5&&next.settings.collectionHours<=12))throw new Error('产出估算条件无效');
  for(const [id,n]of Object.entries(s.recipeLevels||{}))if(catalog.recipes.has(id))next.settings.recipeLevels[id]=integer(n,1,70,'菜谱等级');
  next.favorites=(input.favorites||[]).filter(id=>catalog.berries.has(id));
  next.dishType=['curry','salad','dessert'].includes(input.dishType)?input.dishType:'curry';
  next.islandId=input.islandId||'greengrass';
  if(!islandById(next.islandId))throw new Error('小岛无效');
  if(input.islands&&(typeof input.islands!=='object'||Array.isArray(input.islands)||Object.keys(input.islands).length>ISLANDS.length))throw new Error('岛屿资料无效');
  for(const [id,record]of Object.entries(input.islands||{})){
    const island=islandById(id);if(!island||!record||typeof record!=='object')throw new Error('岛屿资料无效');
    const team=(record.currentTeam||[]).filter(member=>next.profiles.some(x=>x.id===member));
    if(team.length>5||new Set(team).size!==team.length)throw new Error('岛屿队伍重复或超过五只');
    const favorites=island.random?(record.favorites||[]):island.berries;
    if(!Array.isArray(favorites)||favorites.length>3||new Set(favorites).size!==favorites.length||favorites.some(berry=>!catalog.berries.has(berry)))throw new Error('岛屿树果无效');
    next.islands[id]={areaBonus:integer(record.areaBonus??0,0,200,'岛屿营地加成'),favorites:[...favorites],currentTeam:team};
  }
  if(next.favorites.length>3||new Set(next.favorites).size!==next.favorites.length)throw new Error('本周最多选择三种不同树果');
  const week=input.week||{};
  if(week.key&&!/^\d{4}-\d{2}-\d{2}$/.test(week.key))throw new Error('本周日期无效');
  if(week.expertBonus&&!['berry','ingredient','skill'].includes(week.expertBonus))throw new Error('EX 奖励无效');
  next.week={key:week.key||weekKey(),expertBonus:week.expertBonus||'berry'};
  const active=islandById(next.islandId);
  if(active.expert&&next.favorites.length&&active.mainOptions.length&&!active.mainOptions.includes(next.favorites[0]))throw new Error('主树果不符合该 EX 营地');
  rememberIsland(next);
  next.appliedImports=(input.appliedImports||[]).filter(x=>typeof x==='string').slice(-100);
  next.completedMeal=recordedTime(input.completedMeal);
  next.mealPlanning=validatePlanning(catalog,input.mealPlanning);
  next.plannedMealUses=validatePlannedMealUses(catalog,input.plannedMealUses);
  if(next.mealPlanning?.currentPlanId&&!next.plans.some(p=>p.id===next.mealPlanning.currentPlanId)){
    if(next.mealPlanning.kind==='single')next.mealPlanning.currentPlanId=null;else throw new Error('已保存规划的预留计划不存在');
  }
  // Receipts are local operational state, never trusted from an imported backup.
  return next;
}
const uuid=()=>globalThis.crypto.randomUUID();
export function revisionConflict(){return Object.assign(new Error('存档已更新'),{status:409,code:'revision-conflict'});}
export function archiveChanged(message='已同步最新方案，请核对后继续'){return Object.assign(new Error(message),{code:'archive-changed'});}
export class Store {
  constructor(catalog,storage,key=STORAGE_KEY){this.catalog=catalog;this.storage=storage;this.key=key;}
  load() {
    const raw=this.storage.getItem(this.key);
    if(!raw)return initialState();
    let parsed;try{parsed=JSON.parse(raw);}catch{throw new Error('本机存档格式异常');}
    const state=validateState(this.catalog,parsed);
    state.meals=Array.isArray(parsed.meals)?parsed.meals.slice(-20):[];
    return state;
  }
  async mutate(expected,action) {
    const run=()=>{
      const state=this.load();
      if(state.revision!==expected)throw revisionConflict();
      const next=structuredClone(state);
      const changed=action(next);
      if(changed===false)return state;
      invalidateMealPlanning(state,next,this.catalog);
      const checked=validateState(this.catalog,next);
      checked.meals=next.meals.slice(-20);
      checked.revision=state.revision+1;
      try{this.storage.setItem(this.key,JSON.stringify(checked));}catch{throw new Error('保存失败，请导出备份或释放本机浏览器存储空间');}
      return checked;
    };
    return globalThis.window && globalThis.navigator?.locks ? navigator.locks.request(this.key,run) : run();
  }
  saveProfile(expected,profile,baseline=this.load().profiles.find(p=>p.id===profile.id)) {
    if(baseline&&baseline.id!==profile.id)throw archiveChanged('伙伴记录已变化，请重新打开后再保存');
    const normalized=this.catalog.profile(profile);
    if(!normalized.id)normalized.id=uuid();
    return this.mutate(expected,s=>{
      const index=s.profiles.findIndex(x=>x.id===normalized.id);
      if(index>=0)s.profiles[index]=mergeProfileEdits(baseline,normalized,s.profiles[index]);
      else if(baseline)throw archiveChanged('这只宝可梦已在另一端移出，当前编辑仍保留');
      else s.profiles.push(structuredClone(normalized));
    });
  }
  applyPokemonBatch(expected,profiles,importId=uuid()) {
    if(!Array.isArray(profiles)||!profiles.length)throw new Error('请至少勾选一只已核对的宝可梦');
    const additions=profiles.map(profile=>this.catalog.profile({...profile,id:uuid()}));
    return this.mutate(expected,s=>{
      if(s.appliedImports.includes(importId))return false;
      s.profiles.push(...additions);
      s.appliedImports.push(importId);
    });
  }
  applyInventory(expected,items,importId=uuid(),{replace=false,keepIds=[],now=new Date()}={}) {
    return this.mutate(expected,s=>{
      if(s.appliedImports.includes(importId))return false;
      if(replace&&!items.length&&!keepIds.length)throw new Error('请先确认截图里的食材');
      const inventory=replace?{}:s.inventory;
      if(replace)for(const id of keepIds){
        if(!this.catalog.ingredients.has(id))throw new Error('要保留的食材无效');
        if(Object.hasOwn(s.inventory,id))inventory[id]=s.inventory[id];
      }
      for(const item of items) {
        if(!this.catalog.ingredients.has(item.id))throw new Error('请先确认所有食材名称');
        inventory[item.id]=integer(item.quantity,0,9999,'食材数量');
      }
      s.inventory=inventory;
      if(items.length||!replace)s.inventoryRecordedAt=new Date(now).toISOString();
      s.appliedImports.push(importId);
    });
  }
  applyRecipeLevels(expected,items,importId=uuid()) {
    return this.mutate(expected,s=>{
      if(s.appliedImports.includes(importId))return false;
      if(!Array.isArray(items)||!items.length||items.length>100)throw new Error('请选择需要导入的菜谱');
      const seen=new Set();
      for(const item of items){
        if(!this.catalog.recipes.has(item.id)||seen.has(item.id))throw new Error('菜谱无效或重复');
        seen.add(item.id);const level=integer(item.level,1,70,'菜谱等级');
        if(level===1)delete s.settings.recipeLevels[item.id];else s.settings.recipeLevels[item.id]=level;
      }
      s.appliedImports.push(importId);
    });
  }
  confirmMeal(expected,meal,now=new Date()) {
    return this.mutate(expected,s=>{
      if(meal?.projected)throw new Error('备料预测不能扣减实际库存，请先更新背包并核对用量');
      if(!meal.ok)throw new Error('本餐方案不可执行');
      const single=s.mealPlanning?.kind==='single';
      if(meal.planId&&(!single||meal.planId!==s.mealPlanning.id))throw archiveChanged();
      const currentSlot=mealWindow(now).key,slot=single?localMealSlot(s.mealPlanning):currentSlot;
      if(slot>currentSlot)throw new Error('还未到该餐次');
      if(single){
        if(s.mealPlanning.status==='cooked')return false;
        const current=materializeSingleMeal(this.catalog,s,s.mealPlanning,now);
        if(!current?.ok||current.projected||meal.planId!==current.planId||meal.currentPlanId!==current.currentPlanId||meal.recipe.id!==current.recipe.id||!sameCounts(meal.used,current.used))throw archiveChanged('背包或方案已同步，请核对用量');
        meal=current;
      }
      if(!single&&meal.time?.slot&&meal.time.slot!==slot)throw new Error('方案所属餐次已过，请重新规划');
      if(completedMealSlots(s).has(slot))throw new Error('本餐已标记做过，请从下一餐规划');
      for(const [id,n]of Object.entries(meal.used))if((s.inventory[id]||0)<n)throw new Error('库存已变化，请重新计算');
      for(const [id,n]of Object.entries(meal.used))s.inventory[id]=(s.inventory[id]||0)-n;
      if(meal.currentPlanId)s.plans=consumeReservation(s.plans,meal.currentPlanId);
      s.settings.skillBonus=0;s.settings.actualPot=null;
      s.completedMeal=slot;
      if(single)Object.assign(s.mealPlanning,{status:'cooked',recipeLevel:meal.recipeLevel,capacity:meal.capacity.total,strength:meal.strength,
        currentPlanId:s.plans.some(p=>p.id===s.mealPlanning.currentPlanId)?s.mealPlanning.currentPlanId:null});
      s.inventoryRecordedAt=new Date(now).toISOString();
      s.meals.push({id:uuid(),slot,slotOffset:new Date(slot).getTimezoneOffset(),time:s.inventoryRecordedAt,recipeId:meal.recipe.id,recipe:meal.recipe.name,used:meal.used});
    });
  }
  importBackup(expected,input) {
    const replacement=validateState(this.catalog,input);
    return this.mutate(expected,s=>Object.assign(s,replacement,{revision:s.revision,meals:[]}));
  }
}
