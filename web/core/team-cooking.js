import {higherStrengthRecipe,mixedRecipe,potCapacity,recipeEnergy} from './food.js';

const EPS=1e-9;

// Nonnegative packing LP: daily ingredients, three meals and total pot space.
// Slack variables give a feasible origin. Bland's rule resolves degenerate ties;
// separate objective rows prioritize a target dish without a guessed big-M weight.
function maximize(rows,budgets,objectives){
  const n=objectives[0].length,m=rows.length,width=n+m+1;
  const table=rows.map((row,i)=>[...row,...Array.from({length:m},(_,j)=>Number(i===j)),budgets[i]]);
  for(const objective of objectives)table.push([...objective.map(x=>-x),...Array(m+1).fill(0)]);
  const basic=Array.from({length:m},(_,i)=>n+i);
  for(let pivot=0;pivot<10000;pivot++){
    let enter=-1;
    for(let j=0;j<width-1;j++){
      const reduced=table.slice(m).map(row=>row[j]).find(value=>Math.abs(value)>EPS);
      if(reduced<-EPS){enter=j;break;}
    }
    if(enter<0){
      const values=Array(n).fill(0);
      basic.forEach((j,i)=>{if(j<n)values[j]=Math.max(0,table[i][width-1]);});
      return values;
    }
    let leave=-1,ratio=Infinity;
    for(let i=0;i<m;i++)if(table[i][enter]>EPS){
      const next=table[i][width-1]/table[i][enter];
      if(next<ratio-EPS||Math.abs(next-ratio)<=EPS&&(leave<0||basic[i]<basic[leave])){leave=i;ratio=next;}
    }
    if(leave<0)throw new Error('日均料理约束无界');
    const scale=table[leave][enter];
    for(let j=0;j<width;j++)table[leave][j]/=scale;
    for(let i=0;i<table.length;i++)if(i!==leave){
      const factor=table[i][enter];
      if(factor)for(let j=0;j<width;j++)table[i][j]-=factor*table[leave][j];
    }
    basic[leave]=enter;
  }
  throw new Error('日均料理计算未收敛');
}

export function ordinaryCookingCapacity(settings){
  const field=settings.teamEventEffects?.field;
  const base=potCapacity({...settings,actualPot:null,skillBonus:0,eventPotBonus:0,sunday:false,goodCamp:false}).total;
  const duringEvent=base*(field?.potMultiplier||1)+(field?.potBonus||0);
  return Math.round(duringEvent*(settings.goodCamp?1.5:1));
}

export function teamRecipeEnergy(catalog,recipe,settings){
  const boost=settings.teamEventEffects?.field?.recipeIngredientMultiplier;
  const factor=boost?Math.max(1,...recipe.ingredients.map(item=>boost[item.id]||1)):1;
  return recipeEnergy(catalog,recipe,settings.recipeLevels?.[recipe.id]||1)*factor;
}

export function sustainableCooking(catalog,supply,settings={},type='curry',targetId=null){
  for(const [id,n]of Object.entries(supply))if(!catalog.ingredients.has(id)||!Number.isFinite(n)||n<0)throw new Error('队伍食材供给无效');
  const capacity=ordinaryCookingCapacity(settings);
  const area=(1+(Number(settings.areaBonus)||0)/100)*(settings.teamEventEffects?.field?.cookingMultiplier||1);
  const foods=[...catalog.ingredients.values()].filter(i=>(supply[i.id]||0)>EPS);
  const fillerBoost=settings.teamEventEffects?.field?.fillerIngredientMultiplier;
  const recipes=[...catalog.recipes.values()].filter(r=>(type==='all'||r.type===type)&&r.quantity>0&&r.quantity<=capacity&&
    r.ingredients.every(i=>(supply[i.id]||0)>EPS)&&!higherStrengthRecipe(catalog,r,settings.recipeLevels));
  const variables=[...recipes.map(recipe=>({recipe,quantity:recipe.quantity,ingredients:recipe.ingredients,value:teamRecipeEnergy(catalog,recipe,settings)*area})),
    ...foods.map(food=>({food,quantity:1,ingredients:[{id:food.id,quantity:1}],value:food.energy*area*(fillerBoost?.[food.id]||1)}))];
  if(!variables.length)return {basis:'sustainable-daily',energy:0,targetMeals:0,meals:[],used:{},fillers:{},remaining:{...supply},capacity};
  const rows=foods.map(food=>variables.map(v=>v.ingredients.find(i=>i.id===food.id)?.quantity||0));
  const budgets=foods.map(food=>supply[food.id]);
  rows.push(variables.map(v=>Number(Boolean(v.recipe))),variables.map(v=>v.quantity));budgets.push(3,capacity*3);
  const energy=variables.map(v=>v.value),objectives=targetId?[variables.map(v=>Number(v.recipe?.id===targetId)),energy]:[energy];
  const amounts=maximize(rows,budgets,objectives),used={},fillers={},meals=[];
  let totalEnergy=0,targetMeals=0,servings=0;
  variables.forEach((v,i)=>{
    const amount=amounts[i];if(amount<=EPS)return;
    totalEnergy+=amount*v.value;
    for(const ingredient of v.ingredients)used[ingredient.id]=(used[ingredient.id]||0)+ingredient.quantity*amount;
    if(v.recipe){meals.push({id:v.recipe.id,name:v.recipe.name,servings:amount,mixed:false});servings+=amount;if(v.recipe.id===targetId)targetMeals+=amount;}
    else fillers[v.food.id]=amount;
  });
  for(let i=0;i<rows.length;i++)if(rows[i].reduce((sum,a,j)=>sum+a*amounts[j],0)>budgets[i]+1e-6*Math.max(1,budgets[i]))throw new Error('日均料理超出供给');
  const fillerCount=Object.values(fillers).reduce((a,b)=>a+b,0),mixedServings=Math.min(Math.max(0,3-servings),fillerCount);
  if(mixedServings>EPS){
    const mixed=type==='all'?{id:'mixed-all',name:'拌拌料理'}:mixedRecipe(type);
    meals.push({id:mixed.id,name:mixed.name,servings:mixedServings,mixed:true});
  }
  return {basis:'sustainable-daily',energy:Math.max(0,totalEnergy),targetMeals,meals,used,fillers,
    remaining:Object.fromEntries(Object.entries(supply).map(([id,n])=>[id,Math.max(0,n-(used[id]||0))])),capacity};
}
