import {currentTeamRecipes} from './core/recipe-supply.js';
import {DISH_TYPES,potCapacity} from './core/food.js';
import {mealWindow} from './core/meal-planner.js';

export function recipeSupplyDialog(ctx,now){
  const {e,image,help}=ctx,{catalog,state}=ctx.read(),result=currentTeamRecipes(catalog,state);
  let body;
  if(!result.available){
    body='<p class="muted">'+e(result.missing[0]||'队伍资料未完整')+'</p><button type="button" data-page="team" data-dialog-close>设置队伍</button>';
  }else{
    const capacity=potCapacity({...state.settings,sunday:mealWindow(now).sunday}).total;
    const heading='<div class="recipe-supply-heading"><span>'+e(DISH_TYPES[state.dishType])+' · '+result.recipes.length+' 道</span><span>攒齐一份'+help('不含技能食材和食材券，实际收取会有波动。','队伍料理估算说明')+'</span></div>';
    const rows=result.recipes.map(({recipe,hours})=>'<li class="recipe-supply-row">'+image(recipe.image,'','')+'<span class="recipe-supply-name"><strong>'+e(recipe.name)+'</strong>'+(recipe.quantity>capacity?'<small>需 '+recipe.quantity+' 锅位</small>':'')+'</span><span class="recipe-supply-time">约 '+hours+' 小时</span></li>').join('');
    body=heading+(rows?'<ul class="recipe-supply-list">'+rows+'</ul>':'<p class="muted">当前队伍还不能产齐本周料理的主料。</p>');
  }
  return ctx.modal('recipeSupplyDialog','队伍可做料理',body);
}
