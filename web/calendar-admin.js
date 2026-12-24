import { CalendarAdminTransport } from './core/calendar-sync.js';
import {externalLinkIcon,loadingDots,closeIcon} from './icons.js';
import { calendarTime,officialArticle } from './core/calendar.js';
import {emptyState} from './picker.js';

const clonePeriods=periods=>(periods||[]).map(p=>({label:p.label||'活动',startsAt:p.startsAt,endsAt:p.endsAt,timeBasis:p.timeBasis||'local'}));
const inputTime=value=>String(value||'').replace(/Z$/,'');
const dateText=value=>inputTime(value).replace('T',' ');
export class CalendarAdmin {
  constructor({escape,onSaved}){
    this.e=escape;this.onSaved=onSaved;this.transport=new CalendarAdminTransport();this.busy=false;
    this.dialog=document.createElement('dialog');this.dialog.id='calendarAdmin';this.dialog.className='game-dialog calendar-admin';this.dialog.setAttribute('aria-labelledby','calendarAdminTitle');document.body.append(this.dialog);
    this.dialog.addEventListener('input',event=>{
      if(event.target.id==='calendarAdminSearch'){this.search=event.target.value;this.renderList();return;}
      if(!this.draft)return;
      const target=event.target;
      if(target.id==='calendarEditTitle')this.draft.title=target.value;
      const field=target.dataset.periodField;
      if(field){const row=Number(target.closest('[data-period-row]').dataset.periodRow);this.draft.periods[row][field]=target.value;this.draft.overridePeriods=true;this.dialog.querySelector('#calendarOverrideTime').checked=true;}
    });
    this.dialog.addEventListener('change',event=>{
      if(!this.draft)return;
      if(event.target.id==='calendarEditHidden')this.draft.hidden=event.target.checked;
      if(event.target.id==='calendarOverrideTime'){
        this.draft.overridePeriods=event.target.checked;
        if(!event.target.checked){this.draft.periods=clonePeriods(this.current.original.periods);this.renderEditor();}
      }
    });
    this.dialog.addEventListener('click',async event=>{
      const target=event.target.closest('button');if(!target||this.busy)return;
      if(target.dataset.editEvent){this.select(target.dataset.editEvent);return;}
      if(target.hasAttribute('data-add-period')){this.draft.periods.push({label:'活动',startsAt:'',endsAt:'',timeBasis:'local'});this.draft.overridePeriods=true;this.renderEditor();return;}
      if(target.hasAttribute('data-remove-period')){this.draft.periods.splice(Number(target.dataset.removePeriod),1);this.draft.overridePeriods=true;this.renderEditor();return;}
      if(target.id==='saveCalendarEdit')await this.save(false);
      if(target.id==='resetCalendarEdit')await this.save(true);
    });
  }
  message(text,error=false,busy=false){
    const node=this.dialog.querySelector('[data-admin-status]');
    node.innerHTML=text?(busy?loadingDots:'')+'<span>'+this.e(text)+'</span>':'';
    node.classList.toggle('error',error);
  }
  async open(){
    this.data=null;this.current=null;this.draft=null;this.search='';
    this.dialog.innerHTML='<header class="dialog-heading"><h2 id="calendarAdminTitle">活动修正</h2><button type="button" class="dialog-close" data-dialog-close aria-label="关闭活动修正">' + closeIcon + '</button></header><div class="dialog-body"><div role="status" class="notice" data-admin-status></div><div data-admin-content></div></div>';
    this.message('正在读取活动',false,true);
    if(!this.dialog.open)this.dialog.showModal();
    try{this.data=await this.transport.read();this.render();this.message('');}
    catch(error){this.message(error.message,true);}
  }
  render(){
    const content=this.dialog.querySelector('[data-admin-content]');
    if(!this.data.events.length){content.innerHTML=emptyState('img/sunday.svg','暂无活动');return;}
    content.innerHTML='<div class="calendar-admin-layout"><section><label class="field">活动<input id="calendarAdminSearch" type="search" placeholder="搜索活动" value="'+this.e(this.search)+'"></label><div class="calendar-admin-list" data-admin-events></div></section><section class="calendar-admin-editor" data-admin-editor><p class="metadata">选择要修正的活动</p></section></div>';
    this.renderList();if(this.current)this.renderEditor();
  }
  renderList(){
    const q=(this.search||'').trim().toLowerCase(),rows=this.data.events.filter(row=>(row.original.title+' '+row.effective.title).toLowerCase().includes(q));
    this.dialog.querySelector('[data-admin-events]').innerHTML=rows.map(row=>'<button type="button" class="calendar-admin-choice'+(this.current?.original.id===row.original.id?' selected':'')+'" data-edit-event="'+this.e(row.original.id)+'"><strong>'+this.e(row.effective.title)+'</strong><small>'+this.e(row.effective.periods?.map(p=>dateText(p.startsAt)+' — '+dateText(p.endsAt)).join(' · ')||'时间待确认')+'</small>'+(row.modified?'<span class="calendar-edited">'+(row.hidden?'已隐藏':'已修正')+'</span>':'')+'</button>').join('')||emptyState('img/mainskill/helps.png','无匹配活动');
  }
  select(id){
    this.current=this.data.events.find(row=>row.original.id===id);if(!this.current)return;
    this.draft={title:this.current.effective.title,hidden:this.current.hidden,overridePeriods:this.current.overridePeriods,periods:clonePeriods(this.current.effective.periods)};
    this.renderList();this.renderEditor();this.message('');
  }
  renderEditor(){
    const e=this.e,row=this.current,draft=this.draft;
    const originalTimes=row.original.periods?.map(p=>dateText(p.startsAt)+' — '+dateText(p.endsAt)).join('；')||'尚未识别到时间';
    this.dialog.querySelector('[data-admin-editor]').innerHTML='<div class="calendar-admin-source"><strong>'+e(row.original.title)+'</strong><small>'+e(originalTimes)+'</small>'+(officialArticle(row.original.source?.url)?'<a href="'+e(row.original.source.url)+'" target="_blank" rel="noopener noreferrer">打开原公告 '+externalLinkIcon+'</a>':'')+'</div><label class="field">显示名称<input id="calendarEditTitle" maxlength="180" value="'+e(draft.title)+'" placeholder="'+e(row.original.title)+'"></label><div class="calendar-edit-flags"><label class="checkbox"><input type="checkbox" id="calendarEditHidden"'+(draft.hidden?' checked':'')+'>隐藏活动</label><label class="checkbox"><input type="checkbox" id="calendarOverrideTime"'+(draft.overridePeriods?' checked':'')+'>手动修正时间</label></div><div class="calendar-edit-periods">'+draft.periods.map((p,i)=>'<fieldset data-period-row="'+i+'"><legend>时段 '+(i+1)+'</legend><div class="calendar-period-heading"><label class="field">名称<input data-period-field="label" maxlength="50" value="'+e(p.label)+'"></label><button type="button" class="quiet" data-remove-period="'+i+'">移除</button></div><div class="field-grid"><label class="field">开始<input data-period-field="startsAt" type="datetime-local" step="1" value="'+e(inputTime(p.startsAt))+'"></label><label class="field">结束<input data-period-field="endsAt" type="datetime-local" step="1" value="'+e(inputTime(p.endsAt))+'"></label></div><label class="field">时间基准<select data-period-field="timeBasis"><option value="local"'+(p.timeBasis==='local'?' selected':'')+'>游戏当地时间</option><option value="utc"'+(p.timeBasis==='utc'?' selected':'')+'>UTC</option></select></label></fieldset>').join('')+'</div><button type="button" data-add-period'+(draft.periods.length>=16?' disabled':'')+'>添加时段</button><div class="calendar-edit-actions"><button type="button" id="resetCalendarEdit"'+(row.modified?'':' disabled')+'>恢复官方数据</button><button type="button" class="primary" id="saveCalendarEdit">保存修正</button></div>';
  }
  async save(reset){
    const draft=this.draft,row=this.current,id=row.original.id;
    const periods=clonePeriods(draft.periods).map(p=>({...p,startsAt:p.timeBasis==='utc'?inputTime(p.startsAt)+'Z':inputTime(p.startsAt),endsAt:p.timeBasis==='utc'?inputTime(p.endsAt)+'Z':inputTime(p.endsAt)}));
    if(!reset&&draft.overridePeriods){
      if(!periods.length){this.message('请添加至少一个活动时段',true);return;}
      for(const p of periods){const start=calendarTime(p.startsAt,p.timeBasis),end=calendarTime(p.endsAt,p.timeBasis);if(start===null||end===null||end<=start){this.message('请填写正确的开始与结束时间',true);return;}}
    }
    const body={revision:this.data.revision,sourceHash:row.original.source.contentHash};
    if(reset)body.reset=true;else Object.assign(body,{title:draft.title.trim()===row.original.title?'':draft.title,hidden:draft.hidden,overridePeriods:draft.overridePeriods,periods});
    this.busy=true;this.dialog.querySelectorAll('[data-admin-content] button,[data-admin-content] input,[data-admin-content] select').forEach(node=>node.disabled=true);this.message('正在保存',false,true);
    try{this.data=await this.transport.save(id,body);this.select(id);await this.onSaved?.();this.message(reset?'已恢复官方数据':'活动修正已保存');}
    catch(error){this.message(error.message,true);}
    finally{this.busy=false;this.dialog.querySelector('#calendarAdminSearch').disabled=false;this.renderList();this.renderEditor();}
  }
}
