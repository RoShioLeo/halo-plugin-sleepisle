import {searchTerms} from './core/search.js';
import { normalizeName } from './core/catalog.js';
const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const chevron='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 5 7 7-7 7"/></svg>';
const lockIcon='<svg class="field-lock" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></svg>';
const check='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12 4 4L19 6"/></svg>';
const recommended=item=>item.recommended?'<span class="recommended-tag">推荐</span>':'';
export function emptyState(icon,label,action=''){
  return '<div class="game-state"><img src="'+escape(icon)+'" width="48" height="48" alt="">'+
    (label?'<p>'+escape(label)+'</p>':'')+action+'</div>';
}
export function ingredientCount(item,quantity,{detail='',reserveDetail=false,showTitle=true}={}){
  const title=showTitle?' title="'+escape(item.name+(detail?' · '+detail:''))+'"':'';
  const graphic=item.image?'<img src="'+escape(item.image)+'" alt="'+escape(item.name)+'" width="28" height="28" loading="lazy" decoding="async">':escape(item.name);
  return '<span class="ingredient-count'+(reserveDetail?' has-detail':'')+'"'+title+'>'+graphic+
    '<span class="ingredient-count-values"><b>×'+escape(quantity)+'</b>'+
    (reserveDetail?'<small'+(!detail?' class="count-placeholder" aria-hidden="true"':'')+'>'+escape(detail||'预计 +0')+'</small>':'')+'</span></span>';
}
const art=item=>item.stats?'':item.kind==='ingredient-option'&&item.quantity?ingredientCount(item,item.quantity):item.image?'<img src="'+escape(item.image)+'" alt="" width="80" height="80" loading="lazy" decoding="async">':'<span class="choice-placeholder" aria-hidden="true">'+(item.symbol||'+')+'</span>';
export const specialtyBadge=({kind,label,icon})=>'<span class="specialty-tag" data-specialty="'+escape(kind)+'" aria-label="擅长'+escape(label)+'">'+(icon?'<img class="specialty-symbol" src="'+escape(icon)+'" alt="">':'')+'<span>'+escape(label)+'</span></span>';

const metadata=item=>item.stats?'<span class="nature-stats">'+item.stats.map(x=>'<span class="nature-stat '+x.direction+'"><span>'+escape(x.label)+'</span>'+(x.direction==='neutral'?'':'<b aria-label="'+(x.direction==='up'?'提高':'降低')+'">'+(x.direction==='up'?'▲':'▼')+'</b>')+'</span>').join('')+'</span>':item.partnerMeta?'<small class="partner-choice-meta">'+escape(item.partnerMeta.level)+'</small>':item.kind==='ingredient-option'&&item.quantity?'':item.hint?'<small>'+escape(item.hint)+'</small>':'';
const skillGroups=[['持有上限',['Inventory Up']],['帮忙速度',['Helping Speed']],['食材几率',['Ingredient Finder']],['技能几率',['Skill Trigger']],['技能等级',['Skill Level Up']],['树果数量',['Berry Finding']],['帮手奖励',['Helping Bonus']],['活力回复',['Energy Recovery']],['睡眠 EXP',['Sleep EXP']],['研究 EXP',['Research EXP']],['梦之碎片',['Dream Shard']]];
function skillMatrix(visible,selected,allChoices){
  const column=item=>item.id==='Inventory Up L'?'gold':item.tone||'';
  const cell=({item,index},compact=true)=>'<button type="button" class="picker-option skill-option '+(item.tone||'')+'" data-pick-index="'+index+'" aria-label="'+escape('选择 '+item.name)+'" aria-pressed="'+(String(item.id)===String(selected))+'" title="'+escape(item.name+(item.hint?' · '+item.hint:''))+'"'+(item.disabled?' disabled':'')+'><strong>'+escape(compact?(item.id.match(/ [SML]$/)?.[0].trim()||'★'):item.name)+'</strong>'+(item.hint?'<small>'+escape(compact?item.hint.replace(/^(速度|食材|技能|持有上限|主技能等级) /,''):item.hint)+'</small>':'')+'</button>';
  const rows=skillGroups.map(([name,prefixes])=>({name,items:visible.filter(({item})=>prefixes.some(prefix=>String(item.id).startsWith(prefix)))})).filter(row=>row.items.length);
  const singles=rows.filter(row=>{const group=skillGroups.find(([name])=>name===row.name);const all=allChoices.filter(item=>group[1].some(prefix=>String(item.id).startsWith(prefix)));return all.length===1&&column(all[0])==='gold';});
  const families=rows.filter(row=>!singles.includes(row));
  return families.map(row=>'<section class="skill-matrix-row" aria-label="'+escape(row.name)+'"><h3>'+escape(row.name)+'</h3>'+['gold','blue',''].map(tone=>{const entries=row.items.filter(({item})=>column(item)===tone).sort((a,b)=>'SML'.indexOf(a.item.symbol)-'SML'.indexOf(b.item.symbol));return '<div class="skill-matrix-cell">'+(entries.length?entries.map(entry=>cell(entry)).join(''):'<span class="skill-matrix-gap" aria-hidden="true">—</span>')+'</div>';}).join('')+'</section>').join('')+(singles.length?'<div class="skill-single-grid" aria-label="单项金色副技能">'+singles.flatMap(row=>row.items).map(entry=>cell(entry,false)).join('')+'</div>':'');
}
export class PicturePicker {
  constructor(enrich) {
    this.enrich=enrich;this.fields=new Map();this.active=null;
    this.dialog=document.createElement('dialog');this.dialog.id='picturePicker';this.dialog.className='game-dialog picture-picker';
    this.dialog.setAttribute('aria-labelledby','pickerTitle');
    this.dialog.innerHTML='<header class="dialog-heading"><h2 id="pickerTitle">选择</h2><button type="button" class="dialog-close" aria-label="关闭选择">×</button></header><div class="picker-toolbar"><label class="picker-search"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/></svg><input type="search" id="pickerSearch" aria-label="搜索候选" autocomplete="off" placeholder="搜索名称"></label><span id="pickerCount" class="metadata" aria-live="polite"></span></div><div class="picker-grid" id="pickerGrid"></div>';
    document.body.append(this.dialog);
    this.dialog.querySelector('.dialog-close').onclick=()=>this.dialog.close();
    this.dialog.querySelector('#pickerSearch').oninput=()=>this.render();
    this.dialog.querySelector('#pickerSearch').onkeydown=event=>{if(event.key==='Enter'){event.preventDefault();const first=this.dialog.querySelector('[data-pick-index]:not(:disabled)');first?.click();}};
    this.dialog.onclick=event=>{
      if(event.target===this.dialog){const r=this.dialog.getBoundingClientRect();if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)this.dialog.close();}
      const item=event.target.closest('[data-pick-index]');if(item)this.choose(Number(item.dataset.pickIndex));
    };
    this.dialog.onclose=()=>{const field=document.querySelector('[data-picker="'+this.active+'"]');if(field?.isConnected)field.focus();};
    document.addEventListener('click',event=>{const target=event.target.closest('[data-picker]');if(target)this.open(target.dataset.picker);});
  }
  field(id,label,items,value,options={}) {
    const choices=this.enrich(id,items),selected=choices.find(x=>String(x.id)===String(value));
    this.fields.set(id,{id,label,items,value,options,choices});
    if(options.hidden)return '<input type="hidden" data-choice-field="'+id+'" id="'+id+'" value="'+escape(value??'')+'">';
    const item=selected||{name:options.empty||'点这里选择',symbol:'+'};
    const badge=id==='species'&&item.specialty?specialtyBadge(item.specialty):'';
    const action=options.inlineLabel?'<span class="choice-action">'+escape(label)+'</span>':'';
    return '<div class="field choice-field" data-choice-field="'+id+'"><span class="field-label">'+escape(label)+(options.locked?lockIcon:'')+'</span><input type="hidden" id="'+id+'" value="'+escape(value??'')+'"><button type="button" class="picture-choice" data-picker="'+id+'" aria-haspopup="dialog" aria-label="'+escape(label+(options.locked?'（未解锁）':'')+'：'+item.name)+'">'+art(item)+'<span class="choice-copy"><strong>'+escape(item.name)+recommended(item)+'</strong>'+metadata(item)+'</span>'+badge+action+chevron+'</button></div>';
  }
  replace(id,items,value) {
    const old=this.fields.get(id),node=document.querySelector('[data-choice-field="'+id+'"]');
    if(old&&node)node.outerHTML=this.field(id,old.label,items,value,old.options);
  }
  refresh(id,value){const old=this.fields.get(id);if(old)this.replace(id,old.items,value);}
  open(id) {
    const spec=this.fields.get(id);if(!spec||document.body.dataset.busy==='true')return;
    this.active=id;this.choices=this.enrich(id,spec.items).filter(item=>!/^sub\d$/.test(id)||item.id);this.selected=document.getElementById(id)?.value??'';
    document.getElementById('pickerTitle').textContent=spec.label;
    this.terms=this.choices.map(item=>searchTerms(item.name,item.id,item.key,item.hint,item.search,...(item.aliases||[])));
    const search=document.getElementById('pickerSearch');search.value='';search.placeholder=id==='species'?'搜索名称 / 图鉴编号':/Recipe/.test(id)?'搜索料理 / 所需食材':'搜索名称';
    this.render();this.dialog.showModal();search.focus();
  }
  render() {
    const q=normalizeName(document.getElementById('pickerSearch').value);
    const visible=this.choices.map((item,index)=>({item,index})).filter(({index})=>!q||this.terms[index].includes(q));
    document.getElementById('pickerCount').textContent=visible.length+' 项';
    const isSkills=/^sub\d$/.test(this.active);this.dialog.classList.toggle('skill-matrix-picker',isSkills);
    const grid=document.getElementById('pickerGrid');
    if(!visible.length){grid.innerHTML=emptyState('img/mainskill/helps.png',this.choices.length?'无匹配结果':'暂无候选');return;}
    if(isSkills){grid.innerHTML=skillMatrix(visible,this.selected,this.choices);return;}
    grid.innerHTML=visible.map(({item,index})=>{
      const selected=String(item.id)===String(this.selected),foods=item.foods||[];
      return '<button type="button" class="picker-option '+(item.kind||'')+' '+(item.tone||'')+'" data-pick-index="'+index+'" aria-label="'+escape('选择 '+item.name)+'" aria-pressed="'+selected+'"'+(item.disabled?' disabled':'')+'>'+(selected?'<span class="picked-mark">'+check+'</span>':'')+recommended(item)+art(item)+'<strong>'+escape(item.name)+'</strong>'+metadata(item)+(foods.length?'<span class="picker-foods">'+foods.map(x=>ingredientCount(x,x.quantity)).join('')+'</span>':'')+'</button>';
    }).join('');
  }
  choose(index) {
    const item=this.choices[index],spec=this.fields.get(this.active);if(!item||item.disabled||!spec||/^sub\d$/.test(this.active)&&!item.id)return;
    this.dialog.close();this.replace(spec.id,spec.items,item.id);
    document.getElementById(spec.id)?.dispatchEvent(new Event('change',{bubbles:true}));
  }
}
