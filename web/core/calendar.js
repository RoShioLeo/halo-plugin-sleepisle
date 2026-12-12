import { weekKey } from './week.js';
import {calendarTime} from './calendar-time.js';
import {normalizeTeamRules} from './team-event-rules.js';

export const OFFICIAL_NEWS='https://www.pokemonsleep.net/zh/news/';
export const CALENDAR_WEEKS=4;
export const calendarWeekLabel=index=>['本周','下周','第3周','第4周'][index]||'活动';
export const officialArticle=url=>typeof url==='string'&&/^https:\/\/www\.pokemonsleep\.net\/zh\/news\/[0-9]{8,80}\/$/.test(url);
export function isCalendarActivity(event){
  if(['information','maintenance','update','notice','product','goods'].includes(String(event?.category||'').toLowerCase()))return false;
  return !/限定包|礼包|禮包|组合包|組合包|礼盒|禮盒/.test(String(event?.title||'')+' '+String(event?.rawTitle||''));
}
const EVENT_APPEARANCES = [
  [/好眠日/, 'good-sleep', 'gold'],
  [/新月日/, 'new-moon', 'violet'],
  [/新年/, 'new-year', 'orange'],
  [/情人[节節]/, 'valentine', 'rose'],
  [/pok[eé]mon\s*day|[宝寶]可[梦夢]日/i, 'pokemon-day', 'teal'],
  [/春日嘉年[华華]/, 'spring', 'green'],
  [/夏日嘉年[华華]/, 'summer', 'blue'],
  [/[周週]年/, 'anniversary', 'gold'],
  [/[万萬][圣聖][节節]/, 'halloween', 'orange'],
  [/佳[节節]/, 'holiday', 'rose'],
  [/技能[周週]/, 'skill-week', 'blue'],
  [/樹果[周週]/, 'berries', 'teal'],
  [/[备備]料[周週]/, 'ingredients', 'green'],
  [/(?:料理|大餐)[周週]/, 'cooking', 'orange'],
  [/[梦夢]之碎片增量[周週]/, 'shards', 'rose'],
  [/快快[长長]大[周週]/, 'growth', 'gold'],
  [/[机機概几幾]率提升[周週]/, 'rate-up', 'violet'],
  [/奇[迹跡蹟]快照/, 'photo', 'blue'],
  [/秘境研究|[传傳][说說][宝寶]可[梦夢]研究|拉帝[亚亞]斯研究|拉帝[欧歐]斯[与與]心之水滴|雷公.*炎帝.*水君研究/, 'research', 'teal'],
];

export function calendarEventAppearance(event) {
  const title = typeof event?.title === 'string' ? event.title : '';
  const match = EVENT_APPEARANCES.find(([name]) => name.test(title));
  if (match) {
    const [, icon, tone] = match;
    return { icon: `img/misc/calendar-${icon}.png`, tone };
  }
  const tone = event?.category === 'event' ? 'blue' : event?.category === 'campaign' ? 'green' : 'gold';
  return { icon: '', tone };
}

export const calendarIcon = event => calendarEventAppearance(event).icon;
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
export {calendarTime};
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
      teamRules:normalizeTeamRules(raw.teamRules),
      bonuses:Array.isArray(raw.bonuses)?raw.bonuses.filter(b=>b&&typeof b==='object').slice(0,16).map(b=>({type:clean(b.type,80)||'unknown',rawText:clean(b.rawText,200),params:b.params&&typeof b.params==='object'&&!Array.isArray(b.params)&&JSON.stringify(b.params).length<=1500?structuredClone(b.params):{},support:'display_only'})):[],
      reviewIssues:Array.isArray(raw.reviewIssues)?raw.reviewIssues.filter(x=>typeof x==='string').slice(0,12).map(x=>x.slice(0,160)):[]});
  }
  return {enabled:input.enabled!==false,events,status:clean(input.status,30),updatedAt:clean(input.updatedAt,40)};
}
function dayAt(key){const [y,m,d]=key.split('-').map(Number);return new Date(y,m-1,d,4);}
function advance(date,n){const next=new Date(date);next.setDate(next.getDate()+n);return next;}
function keyOf(date){return date.getFullYear()+'-'+String(date.getMonth()+1).padStart(2,'0')+'-'+String(date.getDate()).padStart(2,'0');}
// The published final minute (03:59) or second (03:59:59) belongs to the event.
export function calendarEndExclusive({end,endsAt}){
  return end+(/T\d\d:59Z?$/.test(endsAt)?60000:/:\d\d:59Z?$/.test(endsAt)?1000:0);
}

export function previewStartLabel(start){
  const day=(start.getMonth()+1)+'/'+start.getDate();
  if(start.getHours()===4&&start.getMinutes()===0)return day;
  const clock=[start.getHours(),start.getMinutes()].map(n=>String(n).padStart(2,'0')).join(':');
  return day+' '+clock;
}

export function upcomingEventLabel(period,now){
  const start=new Date(period.start);
  const fullWeek=period.timeBasis==='utc'?period.start+7*86400000:advance(start,7).getTime();
  if(calendarEndExclusive(period)<fullWeek)return previewStartLabel(start);
  // Compare Monday date keys, so hidden weeks, year changes and DST don't affect the count.
  const weeks=(Date.parse(weekKey(start))-Date.parse(weekKey(now)))/(7*86400000);
  return weeks>1?weeks+' 周后':calendarWeekLabel(weeks);
}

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
