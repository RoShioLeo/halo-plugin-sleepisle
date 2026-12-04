import {ingredientCount} from './picker.js';
import { ISLANDS,islandById,currentForecast,weekKey } from './core/week.js';
import { DISH_TYPES,mixedRecipe } from './core/food.js';
import {chevronRightIcon} from './icons.js';

export function createWeekViews(ctx){
  const {e,image,number,select,button,monImage,help}=ctx;
  const berryImages=ids=>ids.map(id=>{const x=ctx.read().catalog.berries.get(id);return image(x.image,x.name,'');}).join('');
  function primaryFields(id,selected,preferred=''){
    const island=islandById(id);if(!island.expert)return '';
    const {catalog}=ctx.read(),choices=selected.filter(berry=>!island.mainOptions.length||island.mainOptions.includes(berry));
    const main=choices.includes(preferred)?preferred:choices[0]||'';
    return '<div class="primary-berries"><span>主树果</span>'+choices.map(berry=>{const x=catalog.berries.get(berry);return '<label><input type="radio" name="weekMainBerry" data-week-main="'+berry+'"'+(main===berry?' checked':'')+'>'+image(x.image,'','')+e(x.name)+'</label>';}).join('')+(choices.length?'':'<span class="metadata">从已选树果中指定</span>')+'</div>';
  }
  function berryFields(id){
    const {catalog,state}=ctx.read(),island=islandById(id),saved=state.islands[id],favorites=id===state.islandId?state.favorites:saved?.favorites||[];
    if(!island.random)return '<div class="preset-berries">'+berryImages(island.berries)+'</div>'+island.berries.map((berry,i)=>'<input type="hidden" id="weekFavorite'+i+'" value="'+berry+'">').join('');
    const tiles=[...catalog.berries.values()].map(x=>'<label class="berry-check"><input type="checkbox" data-week-berry="'+x.id+'"'+(favorites.includes(x.id)?' checked':favorites.length>=3?' disabled':'')+'>'+image(x.image,'','')+'<span>'+e(x.name)+'</span></label>').join('');
    return '<div class="berry-selection-count"><span id="weekBerryCount">'+favorites.length+' / 3</span></div><div class="week-berry-grid">'+tiles+'</div><div id="weekPrimaryBerries">'+primaryFields(id,favorites,favorites[0])+'</div>';
  }
  function summary(){
    const {state}=ctx.read(),island=islandById(state.islandId),review=state.week.key!==weekKey();
    return '<button type="button" class="week-summary" data-dialog="weekDialog" aria-label="编辑本周小岛"><span class="week-land-art">'+image(island.image,'','')+'</span><span class="week-summary-copy"><small>本周小岛</small><strong>'+e(island.name)+'</strong><span title="岛屿加成">+'+state.settings.areaBonus+'%'+(state.settings.goodCamp?image('img/misc/camp.png','好露营券生效','week-camp-badge'):'')+'</span></span><span class="week-summary-icons"><span class="week-dish-icon" title="'+e(DISH_TYPES[state.dishType])+'">'+image(mixedRecipe(state.dishType).image,'','')+'<small>'+e(DISH_TYPES[state.dishType])+'</small></span><span class="week-summary-berries">'+(state.favorites.length?berryImages(state.favorites):'<small>树果待选</small>')+'</span></span>'+(review?'<span class="week-review">本周待更新</span>':'')+'</button>';
  }
  function dialogs(){
    const {state}=ctx.read(),island=islandById(state.islandId);
    const body='<div class="week-form-top">'+select('weekIslandId','小岛',ISLANDS,state.islandId)+select('weekDishType','本周料理',Object.entries(DISH_TYPES).map(([id,name])=>({id,name})),state.dishType)+'</div><div class="section-caption"><h3>喜爱的树果</h3>'+help('普通营地使用固定树果；萌绿之岛每周选择。EX 需要从已选树果中指定主树果。')+'</div><div id="weekBerryFields">'+berryFields(state.islandId)+'</div><div class="week-values">'+number('weekAreaBonus','营地加成 %',state.settings.areaBonus,0,200)+'<div id="weekExpertFields"'+(island.expert?'':' hidden')+'>'+select('weekExpertBonus','本周 EX 奖励',[{id:'berry',name:'树果能量'},{id:'ingredient',name:'食材数量'},{id:'skill',name:'技能几率'}],state.week.expertBonus)+'</div></div><div class="week-camp-control"><label class="icon-toggle"><input type="checkbox" id="weekGoodCamp"'+(state.settings.goodCamp?' checked':'')+'>'+image('img/misc/camp.png','','')+'<span>好露营券</span></label>'+help('作为本周共同条件，应用于所有队员产出、料理锅容量和连续三餐。')+'</div>';
    return ctx.modal('weekDialog','本周小岛',body,'<button type="button" class="quiet" data-page="islands" data-close-week>岛屿管理</button>'+button('save-week','保存本周设置','primary'));
  }
  function page(){
    const {state}=ctx.read();
    const cards=ISLANDS.map(island=>{const saved=state.islands[island.id]||{areaBonus:0,currentTeam:[],favorites:[]},active=island.id===state.islandId;
      return '<article class="island-card'+(active?' current':'')+'"><div class="island-card-art">'+image(island.image,'','')+(active?'<span>本周</span>':'')+'</div><div class="island-card-content"><h3>'+e(island.name)+'</h3><div class="preset-berries">'+(island.random?(saved.favorites.length?berryImages(saved.favorites):'<span class="metadata">每周选择树果</span>'):berryImages(island.berries))+'</div>'+number('islandBonus-'+island.id,'营地加成 %',saved.areaBonus,0,200,'data-island-bonus="'+island.id+'"')+'<div class="island-saved-team">'+saved.currentTeam.map(id=>state.profiles.find(x=>x.id===id)).filter(Boolean).map(p=>monImage(p,'')).join('')+'</div>'+button('choose-island',active?'编辑本周':'设为本周',active?'quiet':'','data-id="'+island.id+'"')+'</div></article>';
    }).join('');
    return '<div class="game-topline"><h2>岛屿管理</h2></div><div class="island-grid">'+cards+'</div>';
  }
  function supply(hours=0,forecast){
    const {catalog,state}=ctx.read();
    forecast??=currentForecast(catalog,state);
    const members=state.currentTeam.map(id=>state.profiles.find(x=>x.id===id)).filter(Boolean).map(p=>monImage(p,''));
    if(state.settings.goPlusEnabled)members.push(image('img/pokemon/pikachu_nightcap.png','睡帽皮卡丘（GO Plus+）',''));
    const portraits=members.length?'<div class="supply-members">'+members.join('')+'</div>':'';
    if(!forecast.available)return '<div class="team-supply"><div class="section-caption"><h3>食材收益</h3><button type="button" class="quiet" data-page="team">设置队伍</button></div>'+portraits+'<span class="metadata">'+e(forecast.missing?.[0]||'队伍资料未完整')+'</span></div>';
    return '<div class="team-supply"><div class="section-caption"><div class="supply-title"><h3>食材收益 '+help('按当前队伍的平均产出估算，实际收取会有波动。')+'</h3><small>个 / 小时</small></div><button type="button" class="supply-recipes" data-dialog="recipeSupplyDialog" aria-haspopup="dialog">队伍料理'+chevronRightIcon+'</button></div>'+portraits+'<div class="supply-foods">'+Object.entries(forecast.ingredients).map(([id,n])=>ingredientCount(catalog.ingredients.get(id),ctx.fmt(n/24,n/24<.1?2:1),{reserveDetail:true,detail:hours>0?'预计 '+(state.inventory[id]||0)+'+'+Math.floor(n*hours/24):'现有 '+(state.inventory[id]||0)})).join('')+'</div></div>';
  }
  return {summary,dialogs,page,berryFields,primaryFields,supply};
}
