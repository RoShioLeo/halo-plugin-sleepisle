import {replaceSingleMeal,selectSingleMeal} from './single-meal.js';
import {completedMealSlots,localMealSlot,previousMealWindow} from './meal-planner.js';
import {planningPreparation,savedPreparation} from './preparation.js';

export const mealRecipeChoice=plan=>plan?.kind==='single'?plan.status==='planned'&&plan.selectionMode==='auto'?'auto':plan.recipeId:'auto';

function inputs(state){
  const plan=state.mealPlanning,{threshold,teamMode,mealStrategy,mealTargetId,mealHours,energyMultiplier,collectionHours,goPlusEnabled,goPlusLevel,...settings}=state.settings;
  const hasSupply=plan?.hours>0||state.currentTeam.length>0||goPlusEnabled;
  const supply=hasSupply?[mealHours,energyMultiplier,collectionHours,goPlusEnabled,goPlusEnabled?goPlusLevel:null,state.currentTeam,state.currentTeam.map(id=>state.profiles.find(p=>p.id===id)),state.islandId,state.favorites,state.week]:null;
  return JSON.stringify([state.inventory,state.inventoryRecordedAt,state.minimum,state.plans,settings,state.dishType,
    plan?.currentPlanId,plan?.avoidOtherRecipes,plan?.hours,plan?.forecastAt,state.plannedMealUses,[...completedMealSlots(state)],supply]);
}

// Recalculate within the archive mutation, so retries use the latest bag and selection.
export function refreshMealSelection(catalog,before,next,now=new Date()){
  const plan=next.mealPlanning;
  if(plan?.kind!=='single'||plan.status!=='planned'||plan.selectionMode!=='auto'||plan.id!==before.mealPlanning?.id||inputs(before)===inputs(next))return;
  // Keep an unconfirmed recipe and its allocation available for a late cook.
  if(!plan.suggested&&localMealSlot(plan)===previousMealWindow(now).key)return;
  // Incomplete team inputs must not prevent saving profiles or settings.
  try{
    const preparation=planningPreparation(catalog,next,savedPreparation(plan,now),now);
    const options={recipeId:'auto',currentPlanId:plan.currentPlanId,avoidOtherRecipes:plan.avoidOtherRecipes,suggested:plan.suggested,...preparation};
    replaceSingleMeal(catalog,next,selectSingleMeal(catalog,next,options,now),options,now);
  }
  catch{ /* The existing plan retains its missing-data warning until inputs are complete. */ }
}
