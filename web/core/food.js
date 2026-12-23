import { integer } from './catalog.js';
export const DEFAULT_BASE_POT=51;
export const DISH_TYPES={curry:'咖哩／浓汤',salad:'沙拉',dessert:'点心／饮料'};
const sum=o=>Object.values(o).reduce((a,n)=>a+n,0);
const satisfies=(stock,recipe)=>recipe.ingredients.every(x=>(stock[x.id]||0)>=x.quantity);
export function mixedRecipe(type) {
  return {id:'mixed-'+type,name:{curry:'拌拌咖哩',salad:'拌拌沙拉',dessert:'拌拌果汁'}[type],image:'img/recipe/'+{curry:'mixedcurry',salad:'mixedsalad',dessert:'mixedjuice'}[type]+'.png',order:{curry:1000,salad:2000,dessert:3000}[type],
    type,ingredients:[],quantity:0,baseEnergy:0,bonus:0,mixed:true};
}
export function getRecipe(catalog,id) {
  if(String(id).startsWith('mixed-')&&DISH_TYPES[id.slice(6)])return mixedRecipe(id.slice(6));
  return catalog.recipes.get(id);
}
export function potCapacity(settings={}) {
  if(settings.actualPot!==null && settings.actualPot!==undefined && settings.actualPot!=='') {
    return {total:integer(settings.actualPot,1,2000,'本餐实际容量'),manual:true,steps:['直接使用游戏显示的本餐总容量']};
  }
  const base=integer(settings.basePot??DEFAULT_BASE_POT,1,1000,'基础锅容量');
  const bonus=integer(settings.skillBonus??0,0,200,'已生效的技能扩容');
  const event=integer(settings.eventPotBonus??0,0,1000,'活动额外容量');
  const beforeCamp=base*(settings.sunday?2:1)+bonus+event;
  const total=Math.round(beforeCamp*(settings.goodCamp?1.5:1));
  return {total,manual:false,steps:['基础 '+base+(settings.sunday?' × 周日 2':''),
    '加已生效技能 '+bonus+'、活动 '+event,settings.goodCamp?'好营地 ×1.5':'无好营地倍率']};
}
export function reserveInventory(catalog,inventory,plans=[],minimum={},currentPlanId=null) {
  const target={},recipeTargets={};
  for(const [id,quantity]of Object.entries(minimum)) {
    if(!catalog.ingredients.has(id))throw new Error('未知预留食材');
    target[id]=integer(quantity,0,9999,'保留数量');
  }
  for(const plan of plans) {
    const recipe=catalog.recipes.get(plan.recipeId);
    if(!recipe)throw new Error('预留菜谱不存在');
    const servings=integer(plan.servings,1,21,'预留份数')-(currentPlanId===plan.id?1:0);
    for(const item of recipe.ingredients)recipeTargets[item.id]=(recipeTargets[item.id]||0)+item.quantity*servings;
  }
  for(const [id,n]of Object.entries(recipeTargets))target[id]=Math.max(target[id]||0,n);
  const protectedCounts={},missing={};
  for(const [id,n]of Object.entries(target)) {
    protectedCounts[id]=Math.min(inventory[id]||0,n);
    if(n>(inventory[id]||0))missing[id]=n-(inventory[id]||0);
  }
  return {target,protected:protectedCounts,missing,enabled:Object.values(target).some(n=>n>0)};
}
export function consumeReservation(plans,id){
  return plans.flatMap(plan=>plan.id!==id?[plan]:plan.servings>1?[{...plan,servings:plan.servings-1}]:[]);
}
export function recipeEnergy(catalog,recipe,level=1) {
  const n=integer(level,1,70,'菜谱等级');
  const baseEnergy=recipe.baseEnergy??Math.round(
    recipe.ingredients.reduce((total,item)=>total+item.quantity*catalog.ingredients.get(item.id).energy,0)
      *(100+Number(recipe.bonus))/100
  );
  const levelPercent=Math.round(catalog.data.recipeLevels[n]*100);
  return Math.round(baseEnergy*levelPercent/100);
}
export function higherStrengthRecipe(catalog,recipe,levels={},level=levels[recipe.id]||1){
  if(recipe.mixed)return null;
  const base=Object.fromEntries(recipe.ingredients.map(item=>[item.id,item.quantity]));
  let competing=null,highest=recipeEnergy(catalog,recipe,level);
  for(const other of catalog.recipes.values()){
    if(other.type!==recipe.type||other.id===recipe.id||!satisfies(base,other))continue;
    const energy=recipeEnergy(catalog,other,levels[other.id]||1);
    if(energy>highest){competing=other;highest=energy;}
  }
  return competing;
}
function greedyFiller(catalog,caps,limit,multipliers={}) {
  const order=[...catalog.ingredients.values()].map(x=>({...x,value:x.energy*(multipliers[x.id]??1)}))
    .sort((a,b)=>b.value-a.value||a.id.localeCompare(b.id));
  const fill={};let value=0,remaining=limit;
  for(const ing of order) {
    const n=Math.min(caps[ing.id]||0,remaining);
    if(n>0){fill[ing.id]=n;remaining-=n;value+=n*ing.value;}
  }
  return {fill,value};
}
// Unit-volume bounded allocation. Branch only when filler would complete a different recipe.
function safeFiller(catalog,base,caps,limit,constraints,multipliers={}) {
  if(!constraints.length)return {...greedyFiller(catalog,caps,limit,multipliers),searchComplete:true};
  const queue=[{caps,...greedyFiller(catalog,caps,limit,multipliers)}],seen=new Set();
  let best={fill:{},value:0},visited=0;
  while(queue.length&&visited<1500) {
    queue.sort((a,b)=>b.value-a.value);
    const item=queue.shift();
    if(item.value<=best.value)continue;
    const key=JSON.stringify(Object.entries(item.caps).sort());
    if(seen.has(key))continue;seen.add(key);visited++;
    const total={...base};for(const [id,n]of Object.entries(item.fill))total[id]=(total[id]||0)+n;
    const clash=constraints.find(r=>satisfies(total,r));
    if(!clash){best=item;continue;}
    for(const ingredient of clash.ingredients) {
      const bound=ingredient.quantity-1-(base[ingredient.id]||0);
      if(bound<0 || bound>=(item.caps[ingredient.id]||0))continue;
      const next={...item.caps,[ingredient.id]:bound};
      const fill=greedyFiller(catalog,next,limit,multipliers);
      if(fill.value>best.value)queue.push({caps:next,...fill});
    }
  }
  return {fill:best.fill,value:best.value,searchComplete:queue.length===0};
}
export function planMeal(catalog,{inventory,recipeId,settings={},plans=[],minimum={},currentPlanId=null,recipeLevels=settings.recipeLevels||{},recipeLevel=recipeLevels[recipeId]||1,avoidOtherRecipes=true,ingredientMultipliers={},extraCaps={},extraReserve={},extraLimit=null}) {
  const recipe=getRecipe(catalog,recipeId);
  if(!recipe)throw new Error('请选择本餐菜谱');
  for(const [id,n]of Object.entries(inventory)) {
    if(!catalog.ingredients.has(id))throw new Error('库存包含未知食材');
    integer(n,0,9999,'库存数量');
  }
  if(currentPlanId) {
    const plan=plans.find(x=>x.id===currentPlanId);
    if(!plan||plan.recipeId!==recipeId)throw new Error('本餐与选中的待做计划不一致');
  }
  const capacity=potCapacity(settings);
  // A serving can use its own stock before the whole batch is ready. Other
  // recipes and explicit ingredient floors still constrain the main course.
  const mainReserve=reserveInventory(catalog,inventory,currentPlanId?plans.filter(p=>p.recipeId!==recipeId):plans,minimum);
  const base=Object.fromEntries(recipe.ingredients.map(x=>[x.id,x.quantity]));
  const issues=[];
  if(recipe.quantity>capacity.total)issues.push('菜谱需要 '+recipe.quantity+' 个位置，本餐容量只有 '+capacity.total);
  for(const item of recipe.ingredients) {
    const stock=inventory[item.id]||0;
    if(stock<item.quantity)issues.push(catalog.ingredients.get(item.id).name+'缺少 '+(item.quantity-stock));
    else if(stock-item.quantity<(mainReserve.protected[item.id]||0))issues.push(catalog.ingredients.get(item.id).name+'的本餐主料与预留冲突');
  }
  if(!issues.length&&avoidOtherRecipes){
    const competing=higherStrengthRecipe(catalog,recipe,recipeLevels,recipeLevel);
    if(competing)issues.push('按当前菜谱等级，这份主料会优先做成「'+competing.name+'」');
  }
  // Calculate filler protection and remaining shortages after releasing just one serving.
  let reserve=mainReserve;
  if(currentPlanId){
    const afterMain={...inventory};
    for(const {id,quantity} of recipe.ingredients)afterMain[id]=Math.max(0,(inventory[id]||0)-quantity);
    reserve=reserveInventory(catalog,afterMain,plans,minimum,currentPlanId);
  }
  if(issues.length)return {ok:false,issues,recipe,capacity,reserve,currentPlanId};
  const caps=Object.fromEntries([...catalog.ingredients.keys()].map(id=>{
    const kept=Math.max(reserve.protected[id]||0,extraReserve[id]||0);
    const available=(inventory[id]||0)-(base[id]||0)-kept;
    return [id,Math.max(0,Math.min(extraCaps[id]??Infinity,available))];
  }));
  const mainEnergy=recipeEnergy(catalog,recipe,recipeLevel),limit=Math.min(extraLimit??Infinity,capacity.total-recipe.quantity);
  const constraints=avoidOtherRecipes&&limit>0?[...catalog.recipes.values()].filter(other=>
    other.type===recipe.type&&!satisfies(base,other)&&recipeEnergy(catalog,other,recipeLevels[other.id]||1)>=mainEnergy):[];
  const extra=safeFiller(catalog,base,caps,limit,constraints,ingredientMultipliers);
  const used={...base};for(const [id,n]of Object.entries(extra.fill))used[id]=(used[id]||0)+n;
  const remaining={...inventory};for(const [id,n]of Object.entries(used))remaining[id]=(remaining[id]||0)-n;
  const areaBonus=Number(settings.areaBonus)||0;
  const strength=Math.floor((mainEnergy+extra.value)*(100+areaBonus)/100);
  return {ok:true,recipe,recipeLevel,capacity,reserve,base,extra:extra.fill,extraEnergy:extra.value,mainEnergy,strength,
    used,remaining,usedQuantity:sum(used),emptySlots:capacity.total-sum(used),currentPlanId,
    searchComplete:extra.searchComplete};
}
export function availableMeals(catalog,args,type) {
  const candidates=[mixedRecipe(type),...[...catalog.recipes.values()].filter(x=>x.type===type)];
  return candidates.map(r=>planMeal(catalog,{...args,recipeId:r.id,recipeLevel:args.recipeLevels?.[r.id]||1})).filter(x=>x.ok);
}
export function bestMeal(catalog,args,type,compare=(a,b)=>b.strength-a.strength||a.usedQuantity-b.usedQuantity) {
  return availableMeals(catalog,args,type).sort(compare).slice(0,5);
}
