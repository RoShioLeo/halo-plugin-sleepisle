import { weekKey } from './week.js';

export const OFFICIAL_NEWS='https://www.pokemonsleep.net/zh/news/';
export const CALENDAR_WEEKS=4;
export const calendarWeekLabel=index=>['本周','下周','第3周','第4周'][index]||'活动';
export const officialArticle=url=>typeof url==='string'&&/^https:\/\/www\.pokemonsleep\.net\/zh\/news\/[0-9]{8,80}\/$/.test(url);
export function isCalendarActivity(event){
  if(['information','maintenance','update','notice','product','goods'].includes(String(event?.category||'').toLowerCase()))return false;
  return !/限定包|礼包|禮包|组合包|組合包|礼盒|禮盒/.test(String(event?.title||'')+' '+String(event?.rawTitle||''));
}
// Fixed mappings use approved game assets or matching project icons; unknown events stay unillustrated.
export function calendarIcon(event){
  const title=typeof event?.title==='string'?event.title:'';
  if(title.includes('梦之碎片增量周'))return 'img/mainskill/shards.png';
  if(title.includes('备料周'))return 'img/mainskill/ingredients.png';
  if(title.includes('料理周')||title.includes('大餐周'))return 'img/mainskill/pot.png';
  if(title.includes('好眠日'))return 'img/misc/calendar-good-sleep.png';
  if(title.includes('新月日'))return 'img/misc/calendar-new-moon.png';
  if(title.includes('技能周'))return 'img/misc/calendar-skill-week.png';
  return '';
}
export function calendarArticleBlocks(body){
  const blocks=[];
  for(const text of (typeof body==='string'?body:'').split(/\n+/).map(line=>line.trim()).filter(Boolean)){
    if(/^【[^】]+】$|^〖[^〗]+〗$|^■/.test(text)||/^(概要|奖励|獎勵|注意事项|注意事項|活动内容|活動內容|活动概要|活動概要)$/.test(text)){blocks.push({type:'heading',text});continue;}
    const bullet=text.match(/^[・･·•‧●]\s*(.+)$/),numbered=text.match(/^(\d{1,3})[.、)]\s+(.+)$/);
    if(bullet||numbered){
      const type=bullet?'unordered':'ordered',item=bullet?bullet[1]:numbered[2],previous=blocks.at(-1),number=numbered?Number(numbered[1]):null;
      if(previous?.type===type&&(!numbered||number===previous.start+previous.items.length))previous.items.push(item);
      else blocks.push({type,items:[item],...(numbered?{start:number}:{})});
      continue;
    }
    blocks.push({type:text.startsWith('※')?'note':'paragraph',text});
  }
  return blocks;
}
const clean=(value,max)=>typeof value==='string'?value.slice(0,max):'';
export function calendarTime(value,basis){
  if(typeof value!=='string'||!['local','utc'].includes(basis))return null;
  const match=value.match(basis==='local'?/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/:/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?Z$/);
  if(!match)return null;
  const p=match.slice(1).map(x=>Number(x||0)),[year,month,day,hour,minute,second]=p;
  if(year<2000||year>2100)return null;
  const result=basis==='local'?new Date(year,month-1,day,hour,minute,second):new Date(Date.UTC(year,month-1,day,hour,minute,second));
  const actual=basis==='local'?[result.getFullYear(),result.getMonth()+1,result.getDate(),result.getHours(),result.getMinutes(),result.getSeconds()]:[result.getUTCFullYear(),result.getUTCMonth()+1,result.getUTCDate(),result.getUTCHours(),result.getUTCMinutes(),result.getUTCSeconds()];
  return p.every((x,i)=>x===actual[i])?result.getTime():null;
}
export function normalizeCalendarFeed(input){
  if(input?.schemaVersion!==1||!Array.isArray(input.events))return {enabled:false,events:[],status:'unavailable',updatedAt:''};
  const events=[],ids=new Set();
  for(const raw of input.events.slice(0,60)){
    if(!officialArticle(raw?.source?.url)||!isCalendarActivity(raw)||typeof raw.title!=='string'||!raw.title.trim()||!Array.isArray(raw.periods))continue;
    const id=clean(raw.id,100);if(!id||ids.has(id))continue;ids.add(id);
    const periods=[],seen=new Set();
    for(const p of raw.periods.slice(0,16)){
      if(!p||typeof p!=='object')continue;
      const start=calendarTime(p.startsAt,p.timeBasis),end=calendarTime(p.endsAt,p.timeBasis);
      if(start===null||end===null||end<=start||end-start>400*86400000)continue;
      const key=start+':'+end;if(seen.has(key))continue;seen.add(key);
      periods.push({id:clean(p.id,80)||'period-'+periods.length,label:clean(p.label,50)||'活动',startsAt:p.startsAt,endsAt:p.endsAt,timeBasis:p.timeBasis,start,end});
    }
    events.push({id,title:clean(raw.title,180),category:clean(raw.category,40)||'unknown',summary:clean(raw.summary,400),periods,
      source:{url:raw.source.url,checkedAt:clean(raw.source.checkedAt,40),publishedAt:clean(raw.source.publishedAt,40),contentHash:clean(raw.source.contentHash,64)},
      islands:Array.isArray(raw.islands)?raw.islands.filter(x=>typeof x==='string').slice(0,12).map(x=>x.slice(0,60)):[],
      bonuses:Array.isArray(raw.bonuses)?raw.bonuses.filter(b=>b&&typeof b==='object').slice(0,16).map(b=>({type:clean(b.type,80)||'unknown',rawText:clean(b.rawText,200),params:b.params&&typeof b.params==='object'&&!Array.isArray(b.params)&&JSON.stringify(b.params).length<=1500?structuredClone(b.params):{},support:'display_only'})):[],
      reviewIssues:Array.isArray(raw.reviewIssues)?raw.reviewIssues.filter(x=>typeof x==='string').slice(0,12).map(x=>x.slice(0,160)):[]});
  }
  return {enabled:input.enabled!==false,events,status:clean(input.status,30),updatedAt:clean(input.updatedAt,40)};
}
function dayAt(key){const [y,m,d]=key.split('-').map(Number);return new Date(y,m-1,d,4);}
function advance(date,n){const next=new Date(date);next.setDate(next.getDate()+n);return next;}
function keyOf(date){return date.getFullYear()+'-'+String(date.getMonth()+1).padStart(2,'0')+'-'+String(date.getDate()).padStart(2,'0');}
export function calendarWindow(feed,now=new Date(),maxLanes=3){
  const start=dayAt(weekKey(now)),end=advance(start,CALENDAR_WEEKS*7);
  // Game days run from local 04:00 to the following 04:00; weeks remain Monday-based.
  const current=new Date(now);current.setHours(current.getHours()-4);const todayKey=keyOf(current);
  const days=Array.from({length:CALENDAR_WEEKS*7},(_,i)=>{const date=advance(start,i);return {key:keyOf(date),month:date.getMonth()+1,day:date.getDate(),start:date.getTime(),end:advance(date,1).getTime(),today:keyOf(date)===todayKey};});
  const entries=[];
  if(feed.enabled)for(const event of feed.events)for(const period of event.periods)if(period.start<end.getTime()&&period.end>start.getTime())entries.push({key:event.id+':'+period.id,event,period});
  const weeks=Array.from({length:CALENDAR_WEEKS},(_,index)=>{
    const weekDays=days.slice(index*7,index*7+7),segments=[];
    for(const entry of entries){const occupied=weekDays.flatMap((d,i)=>entry.period.start<d.end&&entry.period.end>d.start?[i]:[]);if(!occupied.length)continue;segments.push({...entry,start:occupied[0],end:occupied.at(-1)+1});}
    segments.sort((a,b)=>a.start-b.start||b.end-a.end||a.key.localeCompare(b.key));
    const laneEnds=[],visible=[],overflow=[];
    for(const segment of segments){let lane=laneEnds.findIndex(end=>end<=segment.start);if(lane<0)lane=laneEnds.length;laneEnds[lane]=segment.end;if(lane<maxLanes)visible.push({...segment,lane});else overflow.push(segment);}
    return {index,days:weekDays,segments:visible,overflow,lanes:Math.min(maxLanes,laneEnds.length)};
  });
  return {visible:Boolean(feed.enabled),days,weeks,visibleWeeks:feed.enabled?weeks.filter(week=>week.index===0||week.segments.length||week.overflow.length):[],entries,start:start.getTime(),end:end.getTime()};
}
