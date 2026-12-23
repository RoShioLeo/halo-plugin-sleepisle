import {weekKey} from './week.js';
import {localMealSlot} from './meal-planner.js';

export const MEAL_STRATEGIES={balanced:'综合规划',energy:'能量优先',even:'均衡练级',target:'定向练级'};
const MAX_LEVEL=70;
const SUNDAY_PREFERENCE=.03;
const BALANCED_ENERGY_FLOOR=.90;
const LOW_LEVEL=10,MIN_LEVEL_GAP=5;

// Only compare upgraded dishes. Unrecorded recipes also default to Lv.1.
function lowLevelLimit(dishes,levels){
  const known=dishes.map(r=>levels[r.id]).filter(n=>n>1).sort((a,b)=>a-b);
  if(known.length<4)return LOW_LEVEL;
  const lowerQuarter=known[Math.ceil(known.length/4)-1];
  const middle=Math.floor(known.length/2);
  const median=(known[middle]+known[known.length-1-middle])/2;
  return Math.max(LOW_LEVEL,Math.min(lowerQuarter,median-MIN_LEVEL_GAP));
}

export function firstMealPriority(catalog,type,levels,{mode,targetId,counts},recipeId){
  const enabled=mode==='even'||(mode==='balanced'&&!targetId);
  if(recipeId||!enabled)return ()=>false;
  const dishes=[...catalog.recipes.values()].filter(r=>r.type===type);
  const limit=lowLevelLimit(dishes,levels);
  // Give each low-level recipe one opportunity, then resume normal rotation.
  return meal=>!meal.recipe.mixed&&meal.recipeLevel<=limit&&!counts[meal.recipe.id];
}

export function mealPreferences(catalog,state){
  const candidate=state.settings.mealTargetId;
  const targetId=catalog.recipes.get(candidate)?.type===state.dishType?candidate:null;
  const selected=state.settings.mealStrategy||'balanced';
  const mode=selected==='target'&&!targetId?'balanced':selected;
  return {mode,targetId};
}

export function mealStrategy(catalog,state,at){
  const {mode,targetId}=mealPreferences(catalog,state);
  const counts={},week=weekKey(at);
  for(const meal of state.meals||[]){
    const slot=localMealSlot(meal)||meal?.time;
    if(!slot||!Number.isFinite(Date.parse(slot))||weekKey(slot)!==week)continue;
    const recipe=catalog.recipes.get(meal?.recipeId)||catalog.single('recipes',meal?.recipe||'');
    if(recipe)counts[recipe.id]=(counts[recipe.id]||0)+1;
  }
  return {mode,targetId:mode==='balanced'||mode==='target'?targetId:null,counts};
}

function trainable(meal){return !meal.recipe.mixed&&meal.recipeLevel<MAX_LEVEL;}
function practice(meal,counts){
  return trainable(meal)?(MAX_LEVEL-meal.recipeLevel)/(1+(counts[meal.recipe.id]||0)):0;
}
function targetExperience(meal,targetId){
  return meal.recipe.id===targetId&&trainable(meal)?meal.strength:0;
}

export function mealOrder(mode,targetId,counts){
  return (a,b)=>{
    if(mode==='even'){
      const difference=practice(b,counts)-practice(a,counts);
      if(difference)return difference;
    }
    if(mode==='target'){
      const difference=targetExperience(b,targetId)-targetExperience(a,targetId);
      if(difference)return difference;
    }
    return b.strength-a.strength||a.usedQuantity-b.usedQuantity;
  };
}

export function scoreMeal(score,meal,sunday,counts,targetId){
  score.energy+=meal.strength;
  if(sunday)score.sundayEnergy+=meal.strength;
  score.practice+=practice(meal,counts);
  score.targetExperience+=targetExperience(meal,targetId);
  if(trainable(meal))counts[meal.recipe.id]=(counts[meal.recipe.id]||0)+1;
}

function byEnergy(a,b){
  return (b.energy-a.energy)+SUNDAY_PREFERENCE*(b.sundayEnergy-a.sundayEnergy)||
    b.energy-a.energy||b.first.strength-a.first.strength||a.first.usedQuantity-b.first.usedQuantity;
}

export function bestMealScenario(scenarios,{mode,targetId},priority=()=>false){
  if(mode==='energy')return scenarios.sort(byEnergy)[0];
  if(mode==='target')return scenarios.sort((a,b)=>b.targetExperience-a.targetExperience||byEnergy(a,b))[0];

  // Measure the floor against the full set, before preferring low levels.
  const floor=mode==='even'?0:Math.max(...scenarios.map(x=>x.energy))*BALANCED_ENERGY_FLOOR;
  const eligible=scenarios.filter(x=>x.energy>=floor);
  const preferred=eligible.filter(x=>priority(x.first));
  const viable=preferred.length?preferred:eligible;
  if(mode==='even')return viable.sort((a,b)=>b.practice-a.practice||byEnergy(a,b))[0];
  const bestPractice=Math.max(1,...viable.map(x=>x.practice));
  const bestTarget=Math.max(1,...viable.map(x=>x.targetExperience));
  const growth=x=>x.practice/bestPractice+(targetId?x.targetExperience/bestTarget:0);
  return viable.sort((a,b)=>growth(b)-growth(a)||byEnergy(a,b))[0];
}
