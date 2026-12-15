import {ingredientCount} from './picker.js';
import { ISLANDS,islandById,currentForecast,weekKey } from './core/week.js';
import { DISH_TYPES,mixedRecipe } from './core/food.js';
import {chevronRightIcon,settingsIcon} from './icons.js';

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
    const {state}=ctx.read(),island=islandById(state.islandId),monday=weekKey(),review=state.week.key!==monday;
    const start=new Date(monday+'T12:00'),end=new Date(start);end.setDate(start.getDate()+6);
    const date=d=>d.getMonth()+1+'/'+d.getDate();
    const camp=state.settings.goodCamp?image('img/misc/camp.png','好露营券生效','week-camp-badge'):'';
    return '<button type="button" class="week-management" data-page="islands" aria-label="岛屿管理" title="岛屿管理">'+
      '<span class="week-land-art">'+image(island.image,'','')+settingsIcon+'</span></button>'+
      '<button type="button" class="week-summary" data-dialog="weekDialog" aria-label="编辑本周小岛">'+
      '<span class="week-summary-copy"><span class="week-name"><strong>'+e(island.name)+'</strong><b title="岛屿加成">+'+state.settings.areaBonus+'%</b>'+camp+'</span>'+
      '<small>'+(review?'本周待更新':'')+'<span>'+date(start)+' – '+date(end)+'</span></small></span>'+
      '<span class="week-summary-icons"><span class="week-dish-icon">'+image(mixedRecipe(state.dishType).image,'','')+
      '<small>'+e(DISH_TYPES[state.dishType])+'</small></span><span class="week-summary-berries">'+
      (state.favorites.length?berryImages(state.favorites):'<small>树果待选</small>')+'</span></span></button>';
  }
  function dialogs(){
    const {state}=ctx.read(),island=islandById(state.islandId);
    const body='<div class="week-form-top">'+select('weekIslandId','小岛',ISLANDS,state.islandId)+select('weekDishType','本周料理',Object.entries(DISH_TYPES).map(([id,name])=>({id,name})),state.dishType)+'</div><div class="section-caption"><h3>喜爱的树果</h3>'+help('萌绿之岛每周选树果。EX 要从已选树果中指定主树果。')+'</div><div id="weekBerryFields">'+berryFields(state.islandId)+'</div><div class="week-values">'+number('weekAreaBonus','营地加成 %',state.settings.areaBonus,0,200)+'<div id="weekExpertFields"'+(island.expert?'':' hidden')+'>'+select('weekExpertBonus','本周 EX 奖励',[{id:'berry',name:'树果能量'},{id:'ingredient',name:'食材数量'},{id:'skill',name:'技能几率'}],state.week.expertBonus)+'</div></div><div class="week-camp-control"><label class="icon-toggle"><input type="checkbox" id="weekGoodCamp"'+(state.settings.goodCamp?' checked':'')+'>'+image('img/misc/camp.png','','')+'<span>好露营券</span></label>'+help('提高队伍产出和锅容量。')+'</div>';
    return ctx.modal('weekDialog','本周小岛',body,'<button type="button" class="quiet" data-page="islands" data-close-week>岛屿管理</button>'+button('save-week','保存本周设置','primary'));
  }
  function page(){
    const {state}=ctx.read();
    const cards=ISLANDS.map(island=>{
      const id=island.id,active=id===state.islandId,saved=state.islands[id];
      const bonus=(active?state.settings.areaBonus:saved?.areaBonus)??0;
      const fruits=island.random?(active?state.favorites:saved?.favorites||[]):island.berries;
      const team=(active?state.currentTeam:saved?.currentTeam||[]).map(key=>state.profiles.find(p=>p.id===key)).filter(Boolean);
      return '<article class="island-entry'+(active?' current':'')+'">'+
        '<div class="island-row">'+image(island.image,'','island-art')+
        '<div class="island-identity"><h3>'+e(island.name)+'</h3><div class="island-berries">'+
        (fruits.length?berryImages(fruits):'<small>每周选择树果</small>')+'</div></div>'+
        '<button type="button" class="bonus-trigger" aria-expanded="false" aria-controls="bonusEditor-'+id+'" data-bonus-toggle="'+id+'">'+
        '<span class="visually-hidden">'+e(island.name)+'营地加成</span><b>+'+bonus+'%</b>'+chevronRightIcon+'</button></div>'+
        '<div class="bonus-editor" id="bonusEditor-'+id+'" hidden>'+number('islandBonus-'+id,'营地加成 %',bonus,0,200,'data-island-bonus="'+id+'"')+
        (team.length?'<div class="island-saved-team">'+team.map(p=>monImage(p,'')).join('')+'</div>':'')+'</div>'+
        button('choose-island',active?'编辑本周':'设为本周','quiet','data-id="'+id+'" aria-label="'+e(island.name)+(active?'，编辑本周':'，设为本周')+'"')+'</article>';
    }).join('');
    return '<div class="game-topline"><h2>岛屿管理</h2>'+button('leave-islands','返回','tool-action')+'</div><div class="island-list">'+cards+'</div>';
  }
  function supply(hours=0,forecast){
    const {catalog,state}=ctx.read();
    forecast??=currentForecast(catalog,state);
    const members=state.currentTeam.map(id=>state.profiles.find(x=>x.id===id)).filter(Boolean).map(p=>monImage(p,''));
    if(state.settings.goPlusEnabled)members.push(image('img/pokemon/pikachu_nightcap.png','睡帽皮卡丘（GO Plus+）',''));
    const portraits=members.length?'<div class="supply-members">'+members.join('')+'</div>':'';
    if(!forecast.available)return '<div class="team-supply"><div class="section-caption"><h3>食材收益</h3><button type="button" class="tool-action" data-page="team">设置队伍</button></div>'+portraits+'<span class="metadata">'+e(forecast.missing?.[0]||'请补齐队伍资料')+'</span></div>';
    return '<div class="team-supply"><div class="section-caption"><div class="supply-title"><h3>食材收益 '+help('按队伍平均产出估算，不含技能食材和食材券。')+'</h3><small>个 / 小时</small></div><button type="button" class="tool-action supply-recipes" data-dialog="recipeSupplyDialog" aria-haspopup="dialog">队伍料理</button></div>'+portraits+'<div class="supply-foods">'+Object.entries(forecast.ingredients).map(([id,n])=>ingredientCount(catalog.ingredients.get(id),ctx.fmt(n/24,n/24<.1?2:1),{reserveDetail:true,detail:hours>0?'预计 '+(state.inventory[id]||0)+'+'+Math.floor(n*hours/24):'现有 '+(state.inventory[id]||0)})).join('')+'</div></div>';
  }
  return {summary,dialogs,page,berryFields,primaryFields,supply};
}
