// Run from repository root: node bench/meal-acceptance.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {Catalog} from '../web/core/catalog.js';
import {initialState,Store} from '../web/core/storage.js';
import {currentForecast} from '../web/core/week.js';
import {selectSingleMeal,saveSingleMeal,materializeSingleMeal} from '../web/core/single-meal.js';
import {mealWindow} from '../web/core/meal-planner.js';
import {mixedRecipe,planMeal,potCapacity,reserveInventory} from '../web/core/food.js';
import {cases} from './meal-cases.mjs';
import {MEAL_STRATEGIES} from '../web/core/meal-strategy.js';

process.env.TZ='Asia/Shanghai';
const read=file=>JSON.parse(fs.readFileSync(file,'utf8'));
const catalog=new Catalog({...read('web/data/catalog.json'),gameDetails:read('web/data/game-details.json')});
const modes=['balanced','energy','even','target'];
const labels=modes.map(mode=>MEAL_STRATEGIES[mode]);
const total=o=>Object.values(o).reduce((s,n)=>s+n,0);
const fmt=(n,d=4)=>n.toFixed(d);
const foodList=o=>Object.entries(o).map(([id,q])=>catalog.ingredients.get(id).name+'×'+q).join('、');

function fixture(row,index,arrivalSeed){
  const [name,type,day,pot,target,level,team,stock,levels,extras={}]=row;
  const state=initialState();
  state.dishType=type;state.week.key='2026-11-30';state.inventory={...stock};
  Object.assign(state.settings,{basePot:pot,recipeLevels:{...levels,[target]:level},mealTargetId:target,
    goodCamp:Boolean(extras.camp),goPlusEnabled:Boolean(extras.plus),goPlusLevel:extras.plus||1});
  state.minimum=extras.minimum||{};
  if(extras.reserve)state.plans=[{id:'reserve',recipeId:extras.reserve,servings:1}];
  state.profiles=team.map(([id,level,b,c],i)=>{
    const species=catalog.pokemon.get(String(id));
    const ingredients=species.ingredientOptions.map((list,j)=>list[[0,b,c][j]].id);
    return catalog.profile({id:'p'+i,speciesId:String(id),level,nature:'Hardy',skillLevel:3,ingredients,
      subskills:['Helping Speed S','Ingredient Finder M','Inventory Up L','Skill Trigger M','Helping Speed M']});
  });
  state.currentTeam=state.profiles.map(p=>p.id);
  assert.equal(new Set(state.profiles.map(p=>p.speciesId)).size,5);
  const report=currentForecast(catalog,state);assert.ok(report.available);
  const daily=report.ingredients,stockTotals={},timeline=[];let previousTime;
  let seed=(arrivalSeed+index)>>>0;
  function variation(j){
    if(arrivalSeed===undefined)return (index*5+timeline.length*7+j*3)%9;
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    return Math.floor(seed/2**32*9);
  }
  for(let d=day;d<7;d++)for(const hour of [8,12,18]){
    const now=new Date(2026,10,30+d,hour),arrivals={};
    if(previousTime)Object.entries(daily).forEach(([id,n],j)=>{
      const factor=1+(variation(j)-4)*.065;
      const before=stockTotals[id]||0,after=before+n*(now-previousTime)/86400000*factor;
      arrivals[id]=Math.floor(after)-Math.floor(before);stockTotals[id]=after;
    });
    timeline.push({now,arrivals,sunday:d===6});previousTime=now;
  }
  const history=Object.keys(levels)[0];
  for(let i=0;i<Math.min(3,day*3);i++){
    const time=new Date(2026,10,30+day-1,[8,12,18][i]);
    state.meals.push({id:'h'+i,time:time.toISOString(),slot:mealWindow(time).key,recipeId:history,recipe:catalog.recipes.get(history).name,used:{}});
  }
  return {name,state,daily,timeline,target,type};
}

function audit(state,meal){
  const recipe=meal.recipe,level=state.settings.recipeLevels[recipe.id]||1;
  const reserved=reserveInventory(catalog,state.inventory,state.plans,state.minimum).protected;
  assert.ok(meal.ok&&total(meal.used)>0&&total(meal.used)<=potCapacity(state.settings).total);
  assert.ok(recipe.ingredients.every(i=>(meal.used[i.id]||0)>=i.quantity));
  for(const [id,n] of Object.entries(meal.used))assert.ok(Number.isInteger(n)&&n>=0&&n<=(state.inventory[id]||0)-(reserved[id]||0));
  const raw=recipe.ingredients.reduce((s,i)=>s+i.quantity*catalog.ingredients.get(i.id).energy,0);
  const added=Object.entries(meal.used).reduce((s,[id,n])=>s+(n-(recipe.ingredients.find(i=>i.id===id)?.quantity||0))*catalog.ingredients.get(id).energy,0);
  assert.equal(meal.strength,Math.round((Math.round(raw*(1+recipe.bonus/100)*catalog.data.recipeLevels[level])+added)*(1+state.settings.areaBonus/100)));
}

function ledger(state){return {energy:0,practice:0,targetXp:0,counts:Object.fromEntries(state.meals.map(m=>[m.recipeId,state.meals.filter(x=>x.recipeId===m.recipeId).length])),served:{},trace:[]};}
function tally(book,state,meal,target){
  const id=meal.recipe.id,level=state.settings.recipeLevels[id]||1;
  book.energy+=meal.strength;
  if(!meal.recipe.mixed&&level<70){
    book.practice+=(70-level)/(1+(book.counts[id]||0));book.counts[id]=(book.counts[id]||0)+1;
    if(id===target)book.targetXp+=meal.strength;
  }
  book.served[id]=(book.served[id]||0)+1;
  book.trace.push([id,meal.strength,{...meal.used}]);
}
function collect(state,slot){
  state.settings.sunday=slot.sunday;
  for(const [id,n] of Object.entries(slot.arrivals))state.inventory[id]=(state.inventory[id]||0)+n;
}

async function actual(f,mode,afterCooking=null){
  let state=structuredClone(f.state);state.settings.mealStrategy=mode;
  const book=ledger(state),memory={value:null,getItem(){return this.value},setItem(k,v){this.value=v}};
  const store=new Store(catalog,memory,'bench');
  for(const slot of f.timeline){
    collect(state,slot);const options={recipeId:'auto'},meal=selectSingleMeal(catalog,state,options,slot.now);
    if(!meal){book.trace.push(null);continue;}
    audit(state,meal);const bag={...state.inventory};tally(book,state,meal,f.target);
    state.mealPlanning=saveSingleMeal(catalog,state,meal,options,slot.now,'m'+book.trace.length);
    memory.value=JSON.stringify(state);
    state=await store.confirmMeal(state.revision,materializeSingleMeal(catalog,state),slot.now);
    for(const id of catalog.ingredients.keys())assert.equal(state.inventory[id]||0,(bag[id]||0)-(meal.used[id]||0));
    assert.equal(state.mealPlanning.slot,mealWindow(slot.now).key);assert.equal(state.mealPlanning.status,'cooked');
    afterCooking?.(state,meal);
  }
  return book;
}

// Independent comparison schedules share recipe costs but never call the recommender or its scenario scorer.
// Each fixed focus recipe is tried with both opportunistic and persistent ingredient protection.
function reference(f,focus,protect,fill,rotate){
  const state=structuredClone(f.state),book=ledger(state);
  const recipes=[mixedRecipe(f.type),...[...catalog.recipes.values()].filter(r=>r.type===f.type)];
  for(const slot of f.timeline){
    collect(state,slot);
    const args={inventory:state.inventory,settings:state.settings,minimum:state.minimum,plans:state.plans};
    const protectedCounts=reserveInventory(catalog,state.inventory,state.plans,state.minimum).target;
    const held={...state.minimum};
    if(protect&&focus)for(const item of focus.ingredients)held[item.id]=(protectedCounts[item.id]||0)+item.quantity;
    let best=null,bestRank=-1;
    for(const recipe of recipes){
      const targeted=recipe.id===focus?.id;
      const level=state.settings.recipeLevels[recipe.id]||1;
      const meal=planMeal(catalog,{...args,recipeId:recipe.id,recipeLevel:level,minimum:targeted?state.minimum:held,
        extraLimit:Math.max(0,Math.floor((potCapacity(state.settings).total-recipe.quantity)*(targeted?1:fill)))});
      if(!meal.ok||!meal.usedQuantity)continue;
      const rank=targeted?1000:rotate&&!recipe.mixed&&level<70?(70-level)/(1+(book.counts[recipe.id]||0)):0;
      if(rank>bestRank||rank===bestRank&&meal.strength>best.strength){best=meal;bestRank=rank;}
    }
    if(!best){book.trace.push(null);continue;}
    audit(state,best);tally(book,state,best,f.target);state.inventory=best.remaining;
  }
  return book;
}

function score(books,peers){
  const field=k=>Math.max(...peers.map(b=>b[k]));
  const E=field('energy'),P=field('practice'),T=field('targetXp');
  if(!(E>0&&P>0&&T>0))throw Error('未建立可打分的目标参照');
  const utility=b=>.6*b.energy/E+.2*b.practice/P+.2*b.targetXp/T;
  const U=Math.max(...peers.map(utility));
  return [Math.min(utility(books[0])/U,books[0].energy/(.95*E),1),books[1].energy/E,books[2].practice/P,books[3].targetXp/T];
}

export {catalog,fixture,actual,modes};
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
const results=[];
const selectedCase=Number(process.argv.find(a=>a.startsWith('--case='))?.split('=')[1]||0);
for(const [index,row] of cases.entries()){
  if(selectedCase&&selectedCase!==index+1)continue;
  const f=fixture(row,index),books=[];
  for(const mode of modes)books.push(await actual(f,mode));
  const budget={...f.state.inventory};for(const {arrivals} of f.timeline)for(const [id,n] of Object.entries(arrivals))budget[id]=(budget[id]||0)+n;
  const focuses=[null,...[...catalog.recipes.values()].filter(r=>r.type===f.type&&r.ingredients.every(i=>(budget[i.id]||0)>=i.quantity))];
  const peers=[];
  for(const focus of focuses)for(const protect of focus?[false,true]:[false])for(const fill of [0,.5,1])for(const rotate of [true,false]){
    const peer=reference(f,focus,protect,fill,rotate);
    peer.policy={focus:focus?.id,protect,fill,rotate};peers.push(peer);
  }
  const scores=score(books,[...peers,...books]);
  results.push({f,books,scores,referenceCount:peers.length});
  console.log(f.name,scores.map(n=>fmt(n)).join(' '));
  if(selectedCase)for(const key of ['energy','targetXp']){
    const top=peers.reduce((a,b)=>a[key]>b[key]?a:b);
    console.log(key,top.policy,top[key],top.trace,books[key==='energy'?1:3].trace);
  }
}
const passed=results.every(r=>r.scores.every(s=>Number.isFinite(s)&&s>.8));
const fingerprint=createHash('sha256').update(fs.readFileSync(new URL('./meal-cases.mjs',import.meta.url))).digest('hex').slice(0,16);
const lines=['# 食材规划策略验收','','固定样本 '+fingerprint+'。10 组 × 4 策略，每项原始分数须严格大于 0.8。**'+(passed?'通过':'未通过')+'**。','',
  '|组别|餐次|独立参照数|'+labels.join('|')+'|','|---|---:|---:|---:|---:|---:|---:|'];
for(const {f,scores,referenceCount} of results)lines.push('|'+[f.name,f.timeline.length,referenceCount,...scores.map(n=>fmt(n))].join('|')+'|');
lines.push('','每组从指定工作日起回放至周日末餐。五名实装伙伴按实际食材槽和等级预测，收取量施加固定的 ±26% 波动并累计取整。同组所有方案使用相同的逐餐实收。确认做饭后逐项核验用量、预留、容量、能量和实际扣料。菜谱等级按该组录入值保持固定。','',
  '分母取该组全部可执行参照和参测方案的最好成绩。独立参照枚举不同重点菜、留料、追加填锅和轮练组合。它给出可复现的已知最好成绩，全局最优值仍未知。纯追高按实际普通能量打分。均衡练级逐次累加 (70 − 已录等级) / (1 + 本周此前制作次数)，满级和拌拌料理不计。指定菜谱累计目标的普通成功预计经验。综合按归一化能量、练级分、目标经验 60% / 20% / 20% 相加，以同组最好综合成绩归一，再用实际能量 / (同组最高能量 × 95%) 封顶。模拟结算采用普通成功。','');
for(const [i,{f,books,scores}] of results.entries()){
  const s=f.state;
  lines.push('## '+(i+1)+'. '+f.name,'',s.profiles.map(p=>catalog.pokemon.get(p.speciesId).name+' Lv.'+p.level).join('、')+'。锅 '+s.settings.basePot+'。目标为'+catalog.recipes.get(f.target).name+'。','',
    '初始背包为'+foodList(s.inventory)+'。','',
    '菜谱等级为'+Object.entries(s.settings.recipeLevels).map(([id,n])=>catalog.recipes.get(id).name+' Lv.'+n).join('、')+'，其余为 1 级。','',
    '|策略|普通能量|均衡练级分|目标预计经验|目标份数|验收分|','|---|---:|---:|---:|---:|---:|');
  books.forEach((b,j)=>lines.push('|'+[labels[j],b.energy,fmt(b.practice,2),b.targetXp,b.served[f.target]||0,fmt(scores[j])].join('|')+'|'));
  lines.push('');
}
if(!selectedCase)fs.writeFileSync('docs/meal-strategy-acceptance.md',lines.join('\n').trimEnd()+'\n');
if(!passed)process.exitCode=1;
}
