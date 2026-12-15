import {INGREDIENT_UNLOCKS,UNLOCKS} from './core/catalog.js';
import {normalizePokemon} from './core/recognition.js';

export function renderPokemonBatch(target,{rows,catalog,photos,e,monImage,select,input,number,checkbox,notice,onSource,onApply,onRegroup,onDiscard,onError}) {
  const empty={id:'',name:'未确认'},species=[...catalog.pokemon.values()];
  const byId=id=>document.getElementById(id);
  const nativeSelect=(id,label,options,value)=>'<label class="field">'+e(label)+'<select id="'+id+'">'+
    [empty,...options].map(item=>'<option value="'+e(item.id)+'"'+(item.id===value?' selected':'')+'>'+e(item.name)+'</option>').join('')+'</select></label>';
  let active=null;

  function rowMarkup(row,i){
    const p=row.profile,s=p&&catalog.pokemon.get(p.speciesId),title=p?.nickname||s?.name||'待确认';
    const detail=p?[p.nickname&&s.name,p.level&&'Lv.'+p.level,catalog.natures.get(p.nature)?.name].filter(Boolean).join(' · '):row.error;
    const sources=row.indices.map(index=>'<button type="button" data-view-capture="'+index+'" aria-pressed="false">图 '+(index+1)+'</button>').join('');
    return '<article class="batch-pokemon" data-pokemon-row="'+i+'"><div class="batch-pokemon-heading">'+
      '<input type="checkbox" aria-label="导入 '+e(title)+'，第 '+(i+1)+' 组" data-pokemon-include '+(row.include?'checked ':'')+(p?'':'disabled')+'>'+
      (p?monImage(p,'batch-pokemon-image'):'')+'<div class="batch-pokemon-name"><strong>'+e(title)+'</strong>'+
      (detail?'<small>'+e(detail)+'</small>':'')+(row.warnings.length?'<small class="batch-pokemon-note">有资料待核对</small>':'')+'</div>'+
      '<div class="batch-pokemon-tools"><button type="button" class="quiet" data-pokemon-panel="profile" aria-expanded="false">编辑</button>'+
      '<button type="button" class="quiet" data-pokemon-panel="group" aria-expanded="false">调整截图</button></div></div>'+
      '<div class="batch-pokemon-sources" aria-label="这组的截图">'+sources+'</div><div class="batch-pokemon-panel" hidden></div></article>';
  }

  function profileFields(p){
    if(!p)return '';
    const options=catalog.pokemon.get(p.speciesId).ingredientOptions;
    const ingredients=INGREDIENT_UNLOCKS.map((n,i)=>nativeSelect('batchIngredient'+i,'食材 Lv.'+n,
      options[i].map(choice=>catalog.ingredients.get(choice.id)),p.ingredients[i])).join('');
    const skills=UNLOCKS.map((n,i)=>nativeSelect('batchSubskill'+i,'副技能 Lv.'+n,[...catalog.subskills.values()],p.subskills[i])).join('');
    return '<div class="batch-pokemon-fields">'+input('batchNickname','昵称',p.nickname,'maxlength="40"')+
      number('batchLevel','宝可梦等级',p.level,1,100)+nativeSelect('batchNature','性格',[...catalog.natures.values()],p.nature)+
      number('batchSkillLevel','主技能等级',p.skillLevel,1,8)+ingredients+skills+'</div>'+
      '<details class="batch-pokemon-more"><summary>更多资料</summary><div class="batch-pokemon-fields">'+
      number('batchCarry','携带上限',p.carry,1,200)+number('batchFrequency','帮忙间隔 / 秒',p.observedFrequency,1,30000)+
      number('batchRibbon','缎带等级',p.ribbon,0,4)+checkbox('batchShiny','异色',p.shiny)+'</div></details>';
  }

  function profileValues(p,speciesId=p?.speciesId){
    const value=id=>byId(id)?.value||null;
    const options=catalog.pokemon.get(speciesId).ingredientOptions;
    const ingredients=options.map((choices,i)=>choices.find(choice=>choice.id===value('batchIngredient'+i))?.id);
    return {...p,speciesId,ingredients,nickname:value('batchNickname'),level:value('batchLevel'),
      nature:value('batchNature'),skillLevel:value('batchSkillLevel'),carry:value('batchCarry'),
      observedFrequency:value('batchFrequency'),ribbon:value('batchRibbon'),shiny:byId('batchShiny')?.checked,
      subskills:UNLOCKS.map((_,i)=>value('batchSubskill'+i))};
  }

  function profileForm(row){
    return '<form class="batch-pokemon-editor">'+notice(row.warnings)+
      select('batchSpecies','宝可梦种类与形态',species,row.profile?.speciesId||'')+
      '<div class="batch-pokemon-values">'+profileFields(row.profile)+'</div>'+
      '<div class="batch-pokemon-buttons"><button type="button" class="quiet" data-close-pokemon-panel>取消</button><button type="submit" class="primary" data-finish-profile '
      +(row.profile?'':'disabled')+'>完成编辑</button></div></form>';
  }

  function groupForm(row){
    return '<form class="batch-pokemon-editor"><p class="metadata">勾选同一只的全部截图。</p><div class="batch-pokemon-photos">'+
      photos.map((url,index)=>'<label class="batch-pokemon-photo"><img src="'+e(url)+'" alt=""><span><input type="checkbox" name="screenshot" value="'+index+'" '+(row.indices.includes(index)?'checked':'')+'>图 '+(index+1)+'</span></label>').join('')+
      '</div><div class="batch-pokemon-buttons"><button type="button" class="quiet" data-close-pokemon-panel>取消</button><button type="submit" class="primary">识别所选截图</button></div></form>';
  }

  function updateSelection(){
    const n=rows.filter(row=>row.include&&row.profile).length;
    byId('batchPokemonCount').textContent='已选 '+n+' / '+rows.length+' 组';
    byId('applyPokemonBatch').disabled=!n||Boolean(active);
  }

  function closePanel(){
    if(!active)return;
    active.button.setAttribute('aria-expanded','false');active.container.hidden=true;active.container.innerHTML='';
    active=null;updateSelection();
  }

  function render(){
    target.innerHTML='<div class="batch-review-header"><h3>校对宝可梦</h3><output id="batchPokemonCount" role="status" class="metadata"></output></div>'+
      '<div class="batch-pokemon-list">'+rows.map(rowMarkup).join('')+'</div><div class="batch-pokemon-buttons">'+
      '<button type="button" class="quiet" id="discardPokemonBatch">取消本次导入</button><button type="button" id="applyPokemonBatch" class="primary">导入所选</button></div>';
    const list=target.querySelector('.batch-pokemon-list');
    list.onclick=event=>{
      const source=event.target.closest('[data-view-capture]');
      if(source){
        onSource(Number(source.dataset.viewCapture));
        target.closest('dialog')?.querySelector('#captureOriginal')?.scrollIntoView({block:'nearest'});
        return;
      }
      const button=event.target.closest('[data-pokemon-panel]');
      if(event.target.closest('[data-close-pokemon-panel]')){const trigger=active.button;closePanel();trigger.focus();return;}
      if(!button)return;
      const previous=active?.button;
      closePanel();
      if(button===previous)return;
      const card=button.closest('[data-pokemon-row]'),i=Number(card.dataset.pokemonRow),row=rows[i];
      const container=card.querySelector('.batch-pokemon-panel'),mode=button.dataset.pokemonPanel;
      active={button,container,i,profile:row.profile};
      button.setAttribute('aria-expanded','true');container.hidden=false;
      container.innerHTML=mode==='profile'?profileForm(row):groupForm(row);
      onSource(row.indices[0]);updateSelection();
    };
    list.onchange=event=>{
      try{
        const field=event.target;
        if(field.matches('[data-pokemon-include]')){
          rows[Number(field.closest('[data-pokemon-row]').dataset.pokemonRow)].include=field.checked;updateSelection();
        }else if(field.id==='batchSpecies'&&field.value){
          const row=rows[active.i];
          const changed=active.profile&&active.profile.speciesId!==field.value;
          active.profile=active.profile?profileValues(active.profile,field.value):profileFromSpecies(row,field.value);
          if(changed)Object.assign(active.profile,{carry:null,observedFrequency:null});
          active.container.querySelector('.batch-pokemon-values').innerHTML=profileFields(active.profile);
          active.container.querySelector('[data-finish-profile]').disabled=false;
        }
      }catch(error){onError(error);}
    };
    list.onsubmit=event=>{
      event.preventDefault();
      try{
        const i=active.i,row=rows[i];
        if(active.button.dataset.pokemonPanel==='group'){
          const indices=[...event.target.querySelectorAll('[name="screenshot"]:checked')].map(field=>Number(field.value));
          if(!indices.length)throw new Error('请选择至少一张截图');
          onRegroup(indices);return;
        }
        const profile=catalog.profile(profileValues(active.profile));
        rows[i]={...row,profile,error:null,include:row.profile?row.include:true};
        closePanel();render();target.querySelector('[data-pokemon-row="'+i+'"] [data-pokemon-panel="profile"]').focus();
      }catch(error){onError(error);}
    };
    byId('applyPokemonBatch').onclick=()=>onApply(rows.filter(row=>row.include&&row.profile).map(row=>row.profile));
    byId('discardPokemonBatch').onclick=onDiscard;
    updateSelection();
  }

  function profileFromSpecies(row,speciesId){
    if(row.raw){
      try{return normalizePokemon(catalog,{pokemon:{...row.raw,speciesName:null,name:null,speciesId}}).profile;}catch{}
    }
    return catalog.profile({speciesId});
  }

  render();
}
