import {bestMeal,mixedRecipe,planMeal,recipeEnergy} from './food.js';
import {mealOrder,scoreMeal} from './meal-strategy.js';
import {rotationChoices} from './menu-rotation.js';

function collect(stock,additions){
  for(const [id,q] of Object.entries(additions))stock[id]=Math.min(9999,(stock[id]||0)+q);
}

const FUTURE_MEAL_MARGIN=.2;

// Required stock immediately after each meal. A later delivery can cover a
// later course, but never a course cooked before that delivery.
function reserveUpcoming(slots,menu,hard,margin=0){
  let needed={...hard};
  const after=Array(menu.length);
  for(let i=menu.length-1;i>=0;i--){
    after[i]=needed;
    needed={...needed};
    for(const {id,quantity} of menu[i]?.ingredients||[]){
      // Keep the larger of this serving's cushion and the stock needed after it.
      const cushion=(hard[id]||0)+Math.ceil(quantity*margin);
      needed[id]=quantity+Math.max(needed[id]||0,cushion);
    }
    for(const [id,q] of Object.entries(slots[i].additions))needed[id]=Math.max(hard[id]||0,(needed[id]||0)-q);
  }
  return after;
}

function bookMainCourses(catalog,type,config,slots,hard,focus,strategy,firstRecipe){
  const stock={...config.inventory};
  const menu=slots.map((slot,i)=>{
    collect(stock,slot.additions);
    if((i===0&&firstRecipe&&focus.id!==firstRecipe)||focus.quantity>slot.capacity||
        focus.ingredients.some(x=>(stock[x.id]||0)-(hard[x.id]||0)<x.quantity))return null;
    for(const x of focus.ingredients)stock[x.id]-=x.quantity;
    return focus;
  });
  if(!menu.includes(focus))return null;
  const after=reserveUpcoming(slots,menu,hard),counts={...strategy.counts};
  let available={...config.inventory};
  for(const [i,slot] of slots.entries()){
    collect(available,slot.additions);
    const args={...config,inventory:available,settings:slot.settings,plans:slot.plans,currentPlanId:slot.currentPlanId,extraLimit:0,minimum:after[i]};
    if(!menu[i]&&i===0&&firstRecipe)menu[i]=catalog.recipes.get(firstRecipe)||mixedRecipe(type);
    if(!menu[i])menu[i]=bestMeal(catalog,args,type,mealOrder(strategy.mode,strategy.targetId,counts))[0]?.recipe||mixedRecipe(type);
    const meal=planMeal(catalog,{...args,recipeId:menu[i].id,recipeLevel:config.recipeLevels[menu[i].id]||1});
    if(!meal.ok)return null;
    available=meal.remaining;counts[menu[i].id]=(counts[menu[i].id]||0)+1;
  }
  return menu;
}

function spareIngredient(catalog,inventory,minimum,target){
  let best=null,bestSupply=-1;
  for(const [id,n] of Object.entries(inventory)){
    const free=n-(minimum[id]||0);
    if(free<=0)continue;
    const main=target.ingredients.find(item=>item.id===id);
    const supply=main?free/main.quantity:Infinity;
    const food=catalog.ingredients.get(id);
    if(supply>bestSupply||supply===bestSupply&&food.energy<best.energy){best=food;bestSupply=supply;}
  }
  return Object.fromEntries(Object.keys(inventory).map(id=>[id,Number(best?.id===id)]));
}

export function evaluateWeekMenu(catalog,config,slots,menu,hard,strategy,saveExtras=false){
  const after=reserveUpcoming(slots,menu,hard,FUTURE_MEAL_MARGIN);
  const score={first:null,energy:0,sundayEnergy:0,practice:0,targetExperience:0},counts={...strategy.counts};
  const target=catalog.recipes.get(strategy.targetId);
  let inventory={...config.inventory};
  for(const [i,slot] of slots.entries()){
    collect(inventory,slot.additions);
    const recipe=menu[i],extraReserve=after[i];
    const extraLimit=saveExtras&&recipe.id!==strategy.targetId?(recipe.mixed?1:0):null;
    const extraCaps=extraLimit===1?spareIngredient(catalog,inventory,extraReserve,target):undefined;
    const meal=planMeal(catalog,{...config,inventory,settings:slot.settings,plans:slot.plans,currentPlanId:slot.currentPlanId,recipeId:recipe.id,
      recipeLevel:config.recipeLevels[recipe.id]||1,extraLimit,extraCaps,extraReserve});
    if(!meal.ok)return null;
    // A forecast must not silently skip a meal to save all spendable food for later.
    if(!meal.usedQuantity&&(i===0||Object.entries(inventory).some(([id,n])=>n>(extraReserve[id]||0))))return null;
    inventory={...meal.remaining};
    if(!i)score.first=meal;
    if(meal.usedQuantity)scoreMeal(score,meal,slot.sunday,counts,strategy.targetId);
  }
  return score;
}

function* rotateMenu(catalog,config,slots,seed,hard,recipes,strategy,firstRecipe){
  let menu=seed;
  for(let step=0;step<Math.min(4,slots.length);step++){
    const choices=rotationChoices(catalog,config,slots,menu,reserveUpcoming(slots,menu,hard),recipes,strategy,firstRecipe);
    let next=null;
    for(const {index,recipe} of choices){
      const changed=menu.slice();changed[index]=recipe;
      const score=evaluateWeekMenu(catalog,config,slots,changed,hard,strategy);
      if(!score)continue;
      yield score;
      // Follow the most economical swap; keep all alternatives for final scoring.
      if(!next)next=changed;
    }
    if(!next)break;
    menu=next;
  }
}

function* targetMenus(catalog,config,slots,seed,hard,focus,strategy,firstRecipe){
  const mixed=mixedRecipe(focus.type);
  const menu=seed.map((r,i)=>r.id===focus.id||i===0&&firstRecipe?r:mixed);
  const evaluate=()=>evaluateWeekMenu(catalog,config,slots,menu,hard,strategy,true);
  let score=evaluate();
  if(score)yield score;
  // Moving a booked dish later preserves main availability. Try a larger pot
  // before committing scarce ingredients to a smaller serving of the target.
  for(let i=menu.length-1;i>0;i--){
    if(menu[i]===focus||slots[i].capacity<focus.quantity)continue;
    const earlier=menu.findLastIndex((r,j)=>j<i&&r===focus&&(j||!firstRecipe)&&slots[j].capacity<slots[i].capacity);
    if(earlier<0)continue;
    menu[earlier]=mixed;menu[i]=focus;
    score=evaluate();
    if(score)yield score;
  }
}

export function* weekMenus(catalog,config,type,slots,hard,strategy,firstRecipe){
  if(slots.length<2)return;
  const candidates=[...catalog.recipes.values()].filter(r=>r.type===type);
  const premium=r=>recipeEnergy(catalog,r,config.recipeLevels[r.id]||1)-r.ingredients.reduce((s,i)=>s+i.quantity*catalog.ingredients.get(i.id).energy,0);
  candidates.sort((a,b)=>Number(b.id===strategy.targetId)-Number(a.id===strategy.targetId)||premium(b)-premium(a));
  let planned=0;
  for(const focus of candidates){
    const menu=bookMainCourses(catalog,type,config,slots,hard,focus,strategy,firstRecipe);
    if(!menu)continue;
    for(const saveExtras of strategy.targetId===focus.id?[false,true]:[false]){
      const score=evaluateWeekMenu(catalog,config,slots,menu,hard,strategy,saveExtras);
      if(score)yield score;
    }
    if(focus.id===strategy.targetId&&strategy.mode==='target'&&(config.recipeLevels[focus.id]||1)<70)
      yield* targetMenus(catalog,config,slots,menu,hard,focus,strategy,firstRecipe);
    if(strategy.mode==='balanced'&&(focus.id===strategy.targetId||planned===0))
      yield* rotateMenu(catalog,config,slots,menu,hard,candidates,strategy,firstRecipe);
    if(++planned===6)break;
  }
}
