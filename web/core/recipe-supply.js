import {currentForecast} from './week.js';

// Ingredients accumulate in parallel; the slowest main ingredient sets the wait.
export function recipesFromSupply(catalog,dailyIngredients,type){
  const recipes=[];
  for(const recipe of catalog.recipes.values()){
    if(recipe.type!==type||!recipe.ingredients.length)continue;
    let hours=0;
    for(const {id,quantity} of recipe.ingredients){
      const daily=dailyIngredients[id];
      if(!Number.isFinite(daily)||daily<=0){hours=Infinity;break;}
      hours=Math.max(hours,quantity/daily*24);
    }
    if(Number.isFinite(hours))recipes.push({recipe,hours:Math.ceil(hours*2)/2});
  }
  return recipes.sort((a,b)=>a.hours-b.hours||(a.recipe.order||0)-(b.recipe.order||0)||a.recipe.id.localeCompare(b.recipe.id));
}

export function currentTeamRecipes(catalog,state){
  const forecast=currentForecast(catalog,state);
  return {available:forecast.available,missing:forecast.missing||[],recipes:forecast.available?recipesFromSupply(catalog,forecast.ingredients,state.dishType):[]};
}
