import fs from 'node:fs';
import {catalog,fixture,actual,modes} from './meal-acceptance.mjs';
import {cases} from './meal-cases.mjs';
import * as holdout from './meal-holdout.mjs';
import {mixedRecipe,potCapacity,recipeEnergy,reserveInventory} from '../web/core/food.js';

// Cumulative experience from the research community's measured recipe table.
// https://wikiwiki.jp/poke_sleep/料理#recipe_level
const xp=[null,0,1080,2324,3936,5545,7341,9712,12760,16426,20791,25639,30911,36621,
  42922,49882,57551,66001,75131,84981,95642,107159,119576,132938,147309,162621,
  178929,196563,215605,236149,258299,281955,306759,332769,360469,389943,421521,
  455380,491055,528663,568918,611541,656646,704344,754748,807184,862205,920936,
  983590,1050391,1121582,1196687,1319485,1471363,1672589,1930878,2231322,2579312,
  2977994,3413120,3891145,4433557,5054788,5773019,6606405,7599103,8631742,9710333,
  10831445,12036881,13355125];
const [output,levelMode='dynamic',suite='original']=process.argv.slice(2);
if(!output||!['fixed','dynamic'].includes(levelMode)||!['original','holdout'].includes(suite))throw Error('node bench/oracle-replay.mjs output.json [fixed|dynamic] [original|holdout]');
const records=[];
for(const [i,row] of (suite==='holdout'?holdout.cases:cases).entries()){
  const f=fixture(row,i,suite==='holdout'?holdout.arrivalSeed:undefined),state=f.state,ingredients=Object.fromEntries([...catalog.ingredients].map(([id,x])=>[id,{name:x.name,energy:x.energy}]));
  const reserved=reserveInventory(catalog,state.inventory,state.plans,state.minimum).target;
  const initialCount={};
  for(const m of state.meals)initialCount[m.recipeId]=(initialCount[m.recipeId]||0)+1;
  const slots=f.timeline.map(s=>({time:s.now.toISOString(),label:s.now.toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false}),arrivals:s.arrivals,capacity:potCapacity({...state.settings,sunday:s.sunday}).total}));
  const recipes=[mixedRecipe(f.type),...[...catalog.recipes.values()].filter(r=>r.type===f.type)].map(r=>({
    id:r.id,name:r.name,initialLevel:state.settings.recipeLevels[r.id]||1,history:initialCount[r.id]||0,
    main:Object.fromEntries(r.ingredients.map(x=>[x.id,x.quantity])),
    mainEnergy:Array.from({length:71},(_,l)=>l?recipeEnergy(catalog,r,l):0)}));
  const online={};
  for(const mode of modes){
    const experience={};
    const update=(s,m)=>{
      if(m.recipe.mixed||levelMode==='fixed')return;
      const id=m.recipe.id,level=s.settings.recipeLevels[id]||1;
      experience[id]=Math.min(xp[70],(experience[id]??xp[level])+m.strength);
      let next=level;
      while(next<70&&xp[next+1]<=experience[id])next++;
      s.settings.recipeLevels[id]=next;
    };
    online[mode]=await actual(f,mode,update);
  }
  if(state.settings.areaBonus!==0)throw Error('Oracle fixtures require zero area bonus');
  records.push({id:i+1,name:f.name,target:f.target,stock:state.inventory,reserved,slots,recipes,ingredients,online,levelMode,xp});
  console.log(i+1,f.name,online.energy.energy);
}
fs.writeFileSync(output,JSON.stringify(records));
