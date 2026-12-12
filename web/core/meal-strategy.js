import {weekKey} from './week.js';
import {localMealSlot} from './meal-planner.js';

export const MEAL_STRATEGIES={balanced:'综合规划',energy:'能量优先',even:'均衡练级',target:'定向练级'};
const MAX_LEVEL=70;
const SUNDAY_PREFERENCE=.03;
const BALANCED_ENERGY_FLOOR=.95;

export function mealStrategy(catalog,state,now){
  const candidate=state.settings.mealTargetId;
  const targetId=catalog.recipes.get(candidate)?.type===state.dishType?candidate:null;
  const selected=state.settings.mealStrategy||'balanced';
  const mode=selected==='target'&&!targetId?'balanced':selected;
  const counts={},week=weekKey(now);
  for(const meal of state.meals||[]){
    const at=localMealSlot(meal)||meal?.time;
    if(!at||!Number.isFinite(Date.parse(at))||weekKey(at)!==week)continue;
    const recipe=catalog.recipes.get(meal?.recipeId)||catalog.single('recipes',meal?.recipe||'');
    if(recipe)counts[recipe.id]=(counts[recipe.id]||0)+1;
  }
  return {mode,targetId,counts};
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

export function bestMealScenario(scenarios,{mode,targetId}){
  if(mode==='energy')return scenarios.sort(byEnergy)[0];
  if(mode==='even')return scenarios.sort((a,b)=>b.practice-a.practice||byEnergy(a,b))[0];
  if(mode==='target')return scenarios.sort((a,b)=>b.targetExperience-a.targetExperience||byEnergy(a,b))[0];

  const energyFloor=Math.max(...scenarios.map(x=>x.energy))*BALANCED_ENERGY_FLOOR;
  const viable=scenarios.filter(x=>x.energy>=energyFloor);
  const bestPractice=Math.max(1,...viable.map(x=>x.practice));
  const bestTarget=Math.max(1,...viable.map(x=>x.targetExperience));
  const growth=x=>x.practice/bestPractice+(targetId?x.targetExperience/bestTarget:0);
  return viable.sort((a,b)=>growth(b)-growth(a)||byEnergy(a,b))[0];
}
