import {production,profileAtLevel} from './math.js';
import {potCapacity,recipeEnergy} from './food.js';

// Usefulness stays separate from the normalized efficiency score.
// Recipe portions below describe coverage of one ingredient, never complete meals.
export function ingredientUses(catalog,p,{profiles=[],settings={},type='curry',plans=[],inventory={}}={},level=p.level) {
  const projected=profileAtLevel(catalog,p,level||1),report=production(catalog,projected,settings);
  if(!report.available)return {available:false,missing:report.missing,level,items:[]};
  const peers=profiles.filter(x=>x.id!==p.id||!p.id).map(profile=>({profile,report:production(catalog,profile,settings)}));
  const capacity=potCapacity({...settings,actualPot:null,skillBonus:0,eventPotBonus:0,sunday:false}).total;
  const planned=new Map();
  for(const plan of plans)for(const item of catalog.recipes.get(plan.recipeId)?.ingredients||[])planned.set(item.id,(planned.get(item.id)||0)+item.quantity*plan.servings);
  const items=Object.entries(report.ingredients).map(([id,daily])=>{
    const alternatives=peers.filter(x=>x.report.available&&(x.report.ingredients[id]||0)>0).sort((a,b)=>b.report.ingredients[id]-a.report.ingredients[id]);
    const recipes=[...catalog.recipes.values()].filter(r=>r.type===type&&r.quantity<=capacity&&r.ingredients.some(x=>x.id===id))
      .sort((a,b)=>Number(plans.some(p=>p.recipeId===b.id))-Number(plans.some(p=>p.recipeId===a.id))||recipeEnergy(catalog,b,settings.recipeLevels?.[b.id]||1)-recipeEnergy(catalog,a,settings.recipeLevels?.[a.id]||1));
    const recipe=recipes[0],perRecipe=recipe?.ingredients.find(x=>x.id===id).quantity;
    const best=alternatives[0];
    return {id,daily,recipe:recipe?{id:recipe.id,name:recipe.name,image:recipe.image,quantity:perRecipe,ingredientPortions:daily/perRecipe}:null,
      alternatives:alternatives.length,bestPeer:best?{id:best.profile.id,name:best.profile.nickname||catalog.pokemon.get(best.profile.speciesId).name,level:best.profile.level,daily:best.report.ingredients[id]}:null,
      reserveMissing:Math.max(0,(planned.get(id)||0)-(inventory[id]||0))};
  }).sort((a,b)=>Number(b.reserveMissing>0)-Number(a.reserveMissing>0)||b.daily-a.daily);
  const needed=items.find(x=>x.reserveMissing>0),unique=items.find(x=>!x.alternatives),unknownPeers=peers.filter(x=>!x.report.available).length;
  const advice=needed?'可补'+catalog.ingredients.get(needed.id).name+'的预留缺口':unique?'盒子暂无其他已确认的'+catalog.ingredients.get(unique.id).name+'供给':'可与盒子现有食材供给比较';
  return {available:true,level,items,advice,unknownPeers,projected:level!==p.level};
}
