import { integer } from './catalog.js';
import { DEFAULT_BASE_POT } from './food.js';
import { ISLANDS,islandById,rememberIsland,weekKey } from './week.js';
export const STORAGE_KEY='lemonslice-sleepisle-v1';
export function initialState() {
  return {schemaVersion:1,revision:0,profiles:[],inventory:{},plans:[],minimum:{},currentTeam:[],islandId:'greengrass',islands:{},week:{key:weekKey(),expertBonus:'berry'},
    settings:{basePot:DEFAULT_BASE_POT,actualPot:null,skillBonus:0,eventPotBonus:0,sunday:false,goodCamp:false,areaBonus:0,energyMultiplier:1.8,collectionHours:3,threshold:80,recipeLevels:{},teamMode:'balanced',mealHours:[8,12,18]},
    favorites:[],dishType:'curry',appliedImports:[],meals:[]};
}
export function validateState(catalog,input) {
  if(input?.schemaVersion!==1)throw new Error('备份格式或版本不受支持');
  const next=initialState();
  next.revision=Number.isSafeInteger(input.revision)&&input.revision>=0?input.revision:0;
  if(!Array.isArray(input.profiles)||input.profiles.length>500)throw new Error('宝可梦数量超出限制');
  next.profiles=input.profiles.map(x=>{
    const p=catalog.profile(x);
    if(typeof p.id!=='string'||p.id.length>100)throw new Error('个体编号无效');
    return p;
  });
  if(new Set(next.profiles.map(x=>x.id)).size!==next.profiles.length)throw new Error('个体编号重复');
  for(const [id,n]of Object.entries(input.inventory||{})) {
    if(!catalog.ingredients.has(id))throw new Error('库存包含未知食材');
    next.inventory[id]=integer(n,0,9999,'库存数量');
  }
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
    threshold:integer(s.threshold??80,0,100,'留用线'),recipeLevels:{},teamMode:s.teamMode||'balanced'};
  if(!['balanced','berries','ingredients'].includes(next.settings.teamMode))throw new Error('推荐方向无效');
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
  // Receipts are local operational state, never trusted from an imported backup.
  return next;
}
const uuid=()=>globalThis.crypto.randomUUID();
const mealRelevant=s=>JSON.stringify({inventory:s.inventory,plans:s.plans,actualPot:s.settings.actualPot,skillBonus:s.settings.skillBonus});
export class Store {
  constructor(catalog,storage,key=STORAGE_KEY){this.catalog=catalog;this.storage=storage;this.key=key;}
  load() {
    const raw=this.storage.getItem(this.key);
    if(!raw)return initialState();
    let parsed;try{parsed=JSON.parse(raw);}catch{throw new Error('本机资料无法读取，请先导出原始数据备份，不会自动重置');}
    const state=validateState(this.catalog,parsed);
    state.meals=Array.isArray(parsed.meals)?parsed.meals.slice(-20):[];
    return state;
  }
  async mutate(expected,action) {
    const run=()=>{
      const state=this.load();
      if(state.revision!==expected)throw new Error('资料已在其他操作中更新，请刷新后重试');
      const next=structuredClone(state);
      const changed=action(next);
      if(changed===false)return state;
      const checked=validateState(this.catalog,next);
      checked.meals=next.meals.slice(-20);
      checked.revision=state.revision+1;
      try{this.storage.setItem(this.key,JSON.stringify(checked));}catch{throw new Error('保存失败，请导出备份或释放本机浏览器存储空间');}
      return checked;
    };
    return globalThis.window && globalThis.navigator?.locks ? navigator.locks.request(this.key,run) : run();
  }
  saveProfile(expected,profile) {
    return this.mutate(expected,s=>{
      const normalized=this.catalog.profile(profile);
      if(!normalized.id)normalized.id=uuid();
      const index=s.profiles.findIndex(x=>x.id===normalized.id);
      if(index>=0)s.profiles[index]=normalized;else s.profiles.push(normalized);
    });
  }
  applyInventory(expected,items,importId=uuid()) {
    return this.mutate(expected,s=>{
      if(s.appliedImports.includes(importId))return false;
      for(const item of items) {
        if(!this.catalog.ingredients.has(item.id))throw new Error('请先确认所有食材名称');
        s.inventory[item.id]=integer(item.quantity,0,9999,'食材数量');
      }
      s.appliedImports.push(importId);
    });
  }
  confirmMeal(expected,meal) {
    return this.mutate(expected,s=>{
      if(meal?.projected)throw new Error('备料预测不能扣减实际库存，请更新背包后按实际库存计算');
      if(!meal.ok)throw new Error('本餐方案不可执行');
      for(const [id,n]of Object.entries(meal.used))if((s.inventory[id]||0)<n)throw new Error('库存已变化，请重新计算');
      const before={inventory:structuredClone(s.inventory),plans:structuredClone(s.plans),actualPot:s.settings.actualPot,skillBonus:s.settings.skillBonus};
      for(const [id,n]of Object.entries(meal.used))s.inventory[id]=(s.inventory[id]||0)-n;
      if(meal.currentPlanId) s.plans=s.plans.flatMap(x=>x.id===meal.currentPlanId?(x.servings>1?[{...x,servings:x.servings-1}]:[]):[x]);
      s.settings.skillBonus=0;s.settings.actualPot=null;
      s.meals.push({id:uuid(),time:new Date().toISOString(),recipe:meal.recipe.name,used:meal.used,before,after:mealRelevant(s)});
    });
  }
  undoMeal(expected) {
    return this.mutate(expected,s=>{
      const last=s.meals.at(-1);
      if(!last)throw new Error('没有可撤销的做饭记录');
      if(last.after!==mealRelevant(s))throw new Error('库存、计划或扩容已修改，不能用旧记录覆盖新资料');
      Object.assign(s,{inventory:last.before.inventory,plans:last.before.plans});
      s.settings.actualPot=last.before.actualPot;s.settings.skillBonus=last.before.skillBonus;s.meals.pop();
    });
  }
  importBackup(expected,input) {
    const replacement=validateState(this.catalog,input);
    return this.mutate(expected,s=>Object.assign(s,replacement,{revision:s.revision,meals:[]}));
  }
}
