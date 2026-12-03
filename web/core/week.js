import { ISLANDS } from './islands-data.js';
import { forecastTeam } from './team.js';
import { skillEffect } from './math.js';
export { ISLANDS };
export const islandById=id=>ISLANDS.find(x=>x.id===id);
export function weekKey(date=new Date()){
  const d=new Date(date);d.setHours(d.getHours()-4);d.setDate(d.getDate()-((d.getDay()+6)%7));
  return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
}
export const weekNeedsUpdate=(state,date=new Date())=>state.week?.key!==weekKey(date);
export function rememberIsland(state){
  const island=islandById(state.islandId)||ISLANDS[0];
  if(!island.random)state.favorites=[...island.berries];
  state.islands[island.id]={areaBonus:state.settings.areaBonus,favorites:[...state.favorites],currentTeam:[...state.currentTeam]};
}
export function switchIsland(state,id){
  const island=islandById(id);if(!island)throw new Error('请选择有效的小岛');
  rememberIsland(state);const saved=state.islands[id];state.islandId=id;
  state.settings.areaBonus=saved?.areaBonus||0;
  state.favorites=island.random?[...(saved?.favorites||[])]:[...island.berries];
  state.currentTeam=[...(saved?.currentTeam||[])];rememberIsland(state);
}
export function forecastSettings(state){
  const island=islandById(state.islandId);
  return {...state.settings,favorites:state.favorites,expert:island?.expert?{...island.effects,mainBerry:state.favorites[0]||null,bonus:state.week.expertBonus}:null};
}
export function currentForecast(catalog,state){
  const members=state.currentTeam.map(id=>state.profiles.find(x=>x.id===id)).filter(Boolean);
  if(!members.length&&!state.settings.goPlusEnabled)return {available:false,missing:['还没有设置本周队伍'],ingredients:{},members:[]};
  return {...forecastTeam(catalog,members,forecastSettings(state)),count:members.length};
}
export function potExpansionPresets(catalog,state){
  const expert=forecastSettings(state).expert,bonuses=new Set();
  for(const id of state.currentTeam){
    const p=state.profiles.find(x=>x.id===id),s=p&&catalog.pokemon.get(p.speciesId);
    if(!p?.skillLevel||catalog.data.mainSkills[s?.mainSkill]?.kind!=='pot')continue;
    const level=Math.min(8,p.skillLevel+(expert?.mainBerry===s.berry?1:0));
    const amount=skillEffect(catalog,{...p,skillLevel:level}).amount;
    if(Number.isFinite(amount)&&amount>0)bonuses.add(amount);
  }
  return [...bonuses].sort((a,b)=>a-b);
}
export function projectedInventory(inventory,forecast,hours){
  if(!Number.isFinite(hours)||hours<0||hours>168)throw new Error('备料时间应为 0–168 小时');
  if(hours===0)return {inventory:{...inventory},gain:{},hours};
  if(!forecast.available)throw new Error('先补齐本周队伍资料，才能估算备料');
  const stock={...inventory},gain={};
  for(const [id,daily]of Object.entries(forecast.ingredients)){
    gain[id]=Math.max(0,Math.floor(daily*hours/24));stock[id]=Math.min(9999,(stock[id]||0)+gain[id]);
  }
  return {inventory:stock,gain,hours};
}
export function waitForIngredients(target,inventory,forecast,elapsed=0){
  let hours=0,unknown=false;const missing={};
  for(const [id,quantity]of Object.entries(target)){
    const deficit=quantity-(inventory[id]||0);
    if(deficit<=0)continue;
    const daily=forecast.available?forecast.ingredients[id]||0:0;
    const remaining=deficit-Math.floor(daily*elapsed/24);
    if(remaining<=0)continue;
    missing[id]=remaining;
    if(!daily){unknown=true;continue;}
    hours=Math.max(hours,deficit/daily*24-elapsed);
  }
  return {ready:!Object.keys(missing).length,hours:unknown?null:Math.ceil(hours),missing};
}
