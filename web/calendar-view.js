import { normalizeCalendarFeed,calendarWindow,calendarEndExclusive,previewStartLabel,upcomingEventLabel,calendarEventAppearance,calendarArticleBlocks,officialArticle,calendarWeekLabel,OFFICIAL_NEWS } from './core/calendar.js';
import { refreshOfficialCalendar } from './core/calendar-sync.js';
import {externalLinkIcon,chevronRightIcon,loadingDots} from './icons.js';

const ICON='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 2v6m10-6v6M3 11h18m-13 4h3m2 0h3m-8 3h3"/></svg>';
const WEEKDAYS=['一','二','三','四','五','六','日'];
const formatTime=value=>{
  const date=new Date(value);
  return new Intl.DateTimeFormat('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false}).format(date);
};
export function calendarBrief(model,now) {
  const running=[],upcoming=[];
  for(const entry of model.entries){
    if(entry.period.start>+now)upcoming.push(entry);
    else if(+now<calendarEndExclusive(entry.period))running.push(entry);
  }
  running.sort((a,b)=>a.period.end-b.period.end);
  upcoming.sort((a,b)=>a.period.start-b.period.start);
  return {current:running[0],count:new Set(running.map(x=>x.event.id)).size,next:upcoming[0]};
}
function briefName(entry){
  const title=entry.event.title;
  return (title.match(/「([^」]+)」/)?.[1]||title).split(/[：:]/)[0].replace(/^强化发动！/,'').replace(/vol\.\s*\d+$/i,'').trim();
}
export class EventCalendarView {
  constructor(root,{escape,help,onFeed}){
    this.root=root;this.e=escape;this.help=help;this.onFeed=onFeed;this.feed={enabled:false,events:[]};this.loading=null;this.articleCache=new Map();this.articleController=null;
    this.dialog=document.createElement('dialog');this.dialog.id='calendarDetails';this.dialog.className='game-dialog calendar-details';this.dialog.setAttribute('aria-labelledby','calendarDetailTitle');document.body.append(this.dialog);
    this.root.addEventListener('click',event=>{
      const toggle=event.target.closest('[data-agenda-toggle]');
      if(toggle){
        this.expanded=!this.expanded;
        toggle.setAttribute('aria-expanded',String(this.expanded));
        this.root.querySelector('#calendarFull').toggleAttribute('inert',!this.expanded);
      }
      const target=event.target.closest('[data-calendar-entry]');
      if(target)this.open(target.dataset.calendarEntry);
      const more=event.target.closest('[data-calendar-week]');
      if(more)this.openWeek(Number(more.dataset.calendarWeek));
    });
    this.dialog.addEventListener('close',()=>this.articleController?.abort());
    this.dialog.addEventListener('click',event=>{const target=event.target.closest('[data-calendar-open]');if(!target)return;const entry=this.model.entries.find(x=>x.event.id===target.dataset.calendarOpen);if(entry)this.open(entry.key);});
  }
  async load(){
    if(this.loading)return this.loading;
    this.loading=(async()=>{
      const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),35000);
      try{const response=await fetch('api/calendar',{cache:'no-store',credentials:'same-origin',signal:controller.signal});if(!response.ok)return;const data=await response.json();if(data?.schemaVersion!==1||!Array.isArray(data.events))return;this.updateFeed(data);}
      catch{/* Keep the last usable feed; a first-load failure leaves the banner hidden. */}
      finally{clearTimeout(timer);this.loading=null;}
    })();return this.loading;
  }
  updateFeed(data){this.articleCache.clear();this.feed=normalizeCalendarFeed(data);this.render();this.onFeed?.();}
  refresh(){return refreshOfficialCalendar({onUpdate:data=>this.updateFeed(data)});}
  render(now=new Date()){
    const model=calendarWindow(this.feed,now);this.model=model;this.root.hidden=!model.visible;
    if(!model.visible){this.signature=null;this.root.replaceChildren();if(this.dialog.open)this.dialog.close();return;}
    const {current,count,next}=calendarBrief(model,now);
    const signature=JSON.stringify([model.start,model.days.find(d=>d.today)?.key,current?.key,count,next?.key,this.feed]);
    if(signature===this.signature)return;
    this.signature=signature;
    const todayKey=model.days.find(d=>d.today)?.key||'';
    const dates='<span class="brief-days">'+model.weeks[0].days.map((day,i)=>
      '<span'+(day.today?' aria-current="date"':day.key<todayKey?' class="past"':'')+'><small>'+WEEKDAYS[i]+'</small><b>'+day.day+'</b></span>'
    ).join('')+'</span>';
    if(!model.visibleWeeks.length){
      this.expanded=false;
      this.root.innerHTML='<div class="agenda-dates">'+dates+'</div>';
      return;
    }
    const e=this.e,first=model.visibleWeeks[0].days[0],last=model.visibleWeeks.at(-1).days.at(-1);
    const crossYear=first.key.slice(0,4)!==last.key.slice(0,4),range=(crossYear?first.key.slice(0,4)+'/':'')+first.month+'/'+first.day+' — '+(crossYear?last.key.slice(0,4)+'/':'')+last.month+'/'+last.day;
    const active=current?this.briefEvent(current,{count}):'';
    const upcoming=next?this.briefEvent(next,{upcoming:true,now}):'';
    const summary=active||upcoming
      ? '<span class="agenda-row">'+active+upcoming+chevronRightIcon+'</span>'
      : chevronRightIcon;
    const brief='<button type="button" class="agenda-toggle" data-agenda-toggle aria-controls="calendarFull" aria-expanded="'+Boolean(this.expanded)+'"'+
      (current||next?'':' aria-label="活动日历"')+'>'+dates+summary+'</button>';
    this.root.innerHTML=brief+'<div id="calendarFull" class="calendar-reveal"'+(this.expanded?'':' inert')+'>'+
      '<div class="calendar-clip"><div class="event-calendar">'+
      '<div class="calendar-heading"><div class="calendar-title"><span class="calendar-emblem">'+ICON+'</span><div><div class="calendar-title-line"><h2 id="calendarTitle">活动日历</h2>'+this.help('每日 04:00 换日，每周周一 4:00 轮换岛屿。','日历说明')+'</div><span class="calendar-range">'+range+'</span></div></div><a href="'+OFFICIAL_NEWS+'" target="_blank" rel="noopener noreferrer">官方公告 '+externalLinkIcon+'</a></div>'+
      model.visibleWeeks.map((week,row)=>
      '<div class="calendar-sheet'+(row?' calendar-sheet-compact':'')+'"><div class="calendar-week-label"><strong>'+calendarWeekLabel(week.index)+'</strong><span>'+week.days[0].month+'/'+week.days[0].day+' — '+week.days.at(-1).month+'/'+week.days.at(-1).day+'</span></div><div class="calendar-week" style="--calendar-lanes:'+week.lanes+'"><div class="calendar-days">'+week.days.map((d,i)=>'<div class="calendar-day'+(d.today?' is-today':d.key<todayKey?' is-past':'')+(i>4?' is-weekend':'')+'" title="'+d.month+'月'+d.day+'日 星期'+WEEKDAYS[i]+'"'+(d.today?' aria-current="date"':'')+'>'+(row?'':'<small>'+WEEKDAYS[i]+'</small>')+'<span>'+d.day+'</span></div>').join('')+'</div><div class="calendar-tracks">'+week.segments.map(s=>{
        const title=s.event.title.match(/「([^」]+)」/)?.[1]||s.event.title;
        const {icon,tone}=calendarEventAppearance(s.event);
        return '<button type="button" class="calendar-event '+(['campaign','event'].includes(s.event.category)?s.event.category:'other')+'" data-tone="'+tone+'" data-calendar-entry="'+e(s.key)+'" style="grid-column:'+(s.start+1)+' / '+(s.end+1)+';grid-row:'+(s.lane+1)+'" aria-label="查看活动：'+e(s.event.title)+'">'+this.icon(icon)+'<span>'+e(title)+'</span></button>';
      }).join('')+'</div></div>'+(week.overflow.length?'<button type="button" class="calendar-more quiet" data-calendar-week="'+week.index+'">'+calendarWeekLabel(week.index)+'还有 '+week.overflow.length+' 项活动</button>':'')+'</div>').join('')+'</div></div></div>';
  }
  briefEvent(entry,{upcoming=false,count=1,now=new Date()}={}){
    const {icon,tone}=calendarEventAppearance(entry.event);
    const start=new Date(entry.period.start);
    const date=upcoming?'<time class="brief-date" datetime="'+start.toISOString()+'" data-tone="'+tone+'" title="'+
      this.e(previewStartLabel(start))+' 开始">'+upcomingEventLabel(entry.period,now)+'</time>':'';
    const label=upcoming?'下一场':'进行中';
    return '<span class="'+(upcoming?'brief-next':'brief-running')+'">'+
      '<span class="brief-timing">'+label+date+'</span>'+this.icon(icon)+
      '<span class="brief-title" title="'+this.e(entry.event.title)+'">'+this.e(briefName(entry))+'</span>'+
      (count>1?'<b>+'+(count-1)+'</b>':'')+'</span>';
  }
  icon(path){return path?'<img class="calendar-event-icon" src="'+path+'" alt="">':'';}
  articleBody(detail){
    return calendarArticleBlocks(detail.body).map(block=>{
      if(block.type==='heading')return '<h3>'+this.e(block.text)+'</h3>';
      if(block.items){const tag=block.type==='ordered'?'ol':'ul';return '<'+tag+(tag==='ol'?' start="'+block.start+'"':'')+'>'+block.items.map(text=>'<li>'+this.e(text)+'</li>').join('')+'</'+tag+'>';}
      return '<p'+(block.type==='note'?' class="calendar-original-note"':'')+'>'+this.e(block.text)+'</p>';
    }).join('')+(detail.truncated?'<p class="metadata">后续内容请查看官方原文。</p>':'');
  }
  async loadArticle(event){
    this.articleController?.abort();const controller=new AbortController();this.articleController=controller;
    const timer=setTimeout(()=>controller.abort(),15000),key=event.id+':'+(event.source.contentHash||event.source.checkedAt);
    const body=this.dialog.querySelector('[data-calendar-original]');
    try{
      let detail=this.articleCache.get(key);
      if(!detail){const response=await fetch('api/calendar/'+encodeURIComponent(event.id),{cache:'no-store',credentials:'same-origin',signal:controller.signal});if(!response.ok)throw new Error('article');detail=await response.json();
        if(detail?.id!==event.id||typeof detail.body!=='string'||!detail.body.trim()||detail.body.length>64000||!officialArticle(detail.source?.url)||detail.source.url!==event.source.url)throw new Error('article');
        this.articleCache.set(key,detail);if(this.articleCache.size>60)this.articleCache.delete(this.articleCache.keys().next().value);
      }
      if(this.articleController!==controller||!this.dialog.open)return;
      body.lang=detail.language==='zh-Hans'?'zh-Hans':'zh-Hant';body.setAttribute('aria-label','公告正文');
      body.innerHTML=(detail.language==='zh-Hans'?'':'<p class="metadata">暂显示繁体原文。</p>')+this.articleBody(detail);
    }catch{
      if(this.articleController===controller&&this.dialog.open)body.innerHTML='<div class="game-state game-state-error"><strong>公告载入失败</strong></div>';
    }finally{clearTimeout(timer);if(this.articleController===controller)body.setAttribute('aria-busy','false');}
  }
  open(key){
    const entry=this.model.entries.find(x=>x.key===key);if(!entry)return;
    const loading='<div class="game-state" role="status"><span class="calendar-emblem" aria-hidden="true">'+ICON+'</span><p>正在读取公告</p>'+loadingDots+'</div>';
    this.dialog.innerHTML='<header class="dialog-heading"><h2 id="calendarDetailTitle">'+this.e(entry.event.title)+'</h2><button type="button" class="dialog-close" data-dialog-close aria-label="关闭活动详情">×</button></header><div class="dialog-body"><article class="calendar-original" data-calendar-original aria-label="公告正文" aria-busy="true">'+loading+'</article><a class="calendar-source-link" href="'+this.e(entry.event.source.url)+'" target="_blank" rel="noopener noreferrer">查看官方原文 '+externalLinkIcon+'</a></div>';if(!this.dialog.open)this.dialog.showModal();this.dialog.scrollTop=0;this.loadArticle(entry.event);
  }
  openWeek(index){
    const week=this.model.weeks[index];if(!week)return;const events=[...new Map([...week.segments,...week.overflow].map(s=>[s.event.id,s.event])).values()];
    const choices=events.map(event=>{
      const {icon,tone}=calendarEventAppearance(event);
      const dates=event.periods.map(p=>this.e(formatTime(p.startsAt)+' — '+formatTime(p.endsAt))).join(' · ');
      return '<button type="button" class="calendar-week-choice" data-tone="'+tone+'" data-calendar-open="'+this.e(event.id)+'">'+this.icon(icon)+'<span><strong>'+this.e(event.title)+'</strong><small>'+dates+'</small></span><span aria-hidden="true">'+chevronRightIcon+'</span></button>';
    }).join('');
    this.articleController?.abort();this.dialog.innerHTML='<header class="dialog-heading"><h2 id="calendarDetailTitle">'+calendarWeekLabel(index)+'活动</h2><button type="button" class="dialog-close" data-dialog-close aria-label="关闭活动详情">×</button></header><div class="dialog-body calendar-week-list">'+choices+'</div>';if(!this.dialog.open)this.dialog.showModal();this.dialog.scrollTop=0;
  }
}
