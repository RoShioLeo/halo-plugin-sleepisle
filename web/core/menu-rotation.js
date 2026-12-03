import {recipeEnergy} from './food.js';

// A substitution must leave enough ingredients for every already booked main.
// Rank a small set of different dishes, then price the complete menu with filler.
export function rotationChoices(catalog,config,slots,menu,after,recipes,strategy,firstRecipe){
  const inventory={...config.inventory},counts={...strategy.counts};
  const level=r=>config.recipeLevels[r.id]||1;
  const premium=new Map(recipes.map(r=>[r.id,recipeEnergy(catalog,r,level(r))-
    r.ingredients.reduce((s,x)=>s+x.quantity*catalog.ingredients.get(x.id).energy,0)]));
  for(const r of menu)counts[r.id]=(counts[r.id]||0)+1;
  const choices=new Map(),firstChoices=[];
  for(const [i,old] of menu.entries()){
    const slot=slots[i];
    for(const [k,q] of Object.entries(slot.additions))inventory[k]=Math.min(9999,(inventory[k]||0)+q);
    if(i||!firstRecipe){
      for(const r of recipes){
        if(r.id===old.id||level(r)>=70||r.quantity>slot.capacity)continue;
        const gain=(70-level(r))/(1+(counts[r.id]||0))-(old.mixed?0:(70-level(old))/counts[old.id]);
        if(gain<=0||r.ingredients.some(x=>(inventory[x.id]||0)-(after[i][x.id]||0)<x.quantity))continue;
        const lost=Math.max(0,(premium.get(old.id)||0)-(premium.get(r.id)||0));
        const rank=gain/(1+lost/slot.capacity);
        // Look at an unpractised dish now as well as its best later slot.
        // Subsequent servings still compete on their marginal value in the menu.
        if(i===0&&!strategy.counts[r.id])firstChoices.push({index:i,recipe:r,rank});
        const previous=choices.get(r.id);
        if(!previous||rank>previous.rank)choices.set(r.id,{index:i,recipe:r,rank});
      }
    }
    for(const x of old.ingredients)inventory[x.id]-=x.quantity;
  }
  const byRank=(a,b)=>b.rank-a.rank;
  const best=[...choices.values()].sort(byRank).slice(0,4);
  const now=firstChoices.filter(first=>!best.some(x=>x.index===0&&x.recipe===first.recipe));
  return best.concat(now.sort(byRank).slice(0,4));
}
