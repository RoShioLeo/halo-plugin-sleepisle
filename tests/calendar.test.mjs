import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeCalendarFeed,calendarWindow,calendarTime,calendarIcon,calendarArticleBlocks } from '../web/core/calendar.js';

const notice=(id='12345678',start='2026-11-23T04:00',end='2026-11-30T03:59:59')=>({id,title:'测试活动',category:'event',source:{url:'https://www.pokemonsleep.net/zh/news/'+id+'/'},periods:[{id:'main',startsAt:start,endsAt:end,timeBasis:'local'}]});
const feed=events=>normalizeCalendarFeed({schemaVersion:1,enabled:true,events});

test('original notices distinguish section headings, grouped lists and footnotes without rewriting the text',()=>{
  const blocks=calendarArticleBlocks('概要\n\n原文段落。\n獎勵\n【所有日子】\n・ 食材獲得量提升。\n\n· 睡眠EXP增加。\n※ 原文注意事項。\n1. 首項\n2. 次項\n5. 原文第五項\n<script>只是文字</script>');
  assert.deepEqual(blocks.slice(0,4),[{type:'heading',text:'概要'},{type:'paragraph',text:'原文段落。'},{type:'heading',text:'獎勵'},{type:'heading',text:'【所有日子】'}]);
  assert.deepEqual(blocks[4],{type:'unordered',items:['食材獲得量提升。','睡眠EXP增加。']});assert.equal(blocks[5].type,'note');
  assert.deepEqual(blocks[6],{type:'ordered',start:1,items:['首項','次項']});assert.deepEqual(blocks[7],{type:'ordered',start:5,items:['原文第五項']});
  assert.equal(blocks[8].text,'<script>只是文字</script>');assert.deepEqual(calendarArticleBlocks(null),[]);
});

test('established events reuse game icons while unknown events have no generated icon',()=>{
  assert.equal(calendarIcon({title:'「梦之碎片增量周vol.3」'}),'img/mainskill/shards.png');
  assert.equal(calendarIcon({title:'「备料周vol.1」'}),'img/mainskill/ingredients.png');
  assert.equal(calendarIcon({title:'「分量加大！料理周vol.3」'}),'img/mainskill/pot.png');
  assert.equal(calendarIcon({title:'未来的新活动',icon:'https://elsewhere.example/icon.svg'}),'');
  assert.equal(calendarIcon({title:'第41次「好眠日」'}),'img/misc/calendar-good-sleep.png');
  assert.equal(calendarIcon({title:'第20次「新月日」'}),'img/misc/calendar-new-moon.png');
  assert.equal(calendarIcon({title:'「强化发动！技能周vol.4」'}),'img/misc/calendar-skill-week.png');
});

test('calendar uses the current game week and next week, including cross-year windows',()=>{
  const result=calendarWindow(feed([notice()]),new Date(2026,10,29,12));
  assert.equal(result.visible,true);assert.equal(result.days.length,14);assert.equal(result.days[0].key,'2026-11-23');assert.equal(result.days.at(-1).key,'2026-12-06');
  const crossing=calendarWindow(feed([]),new Date(2026,11,31,12));
  assert.equal(crossing.days[0].key,'2026-12-28');assert.equal(crossing.days.at(-1).key,'2027-01-10');
});
test('Monday 04:00 rollover and exclusive ends do not add an extra Monday to a weekly event',()=>{
  const data=feed([notice('12345678','2026-11-16T04:00','2026-11-23T04:00')]);
  const before=calendarWindow(data,new Date(2026,10,23,3,59));
  assert.equal(before.visible,true);assert.equal(before.weeks[0].segments[0].end,7);assert.equal(before.weeks[1].segments.length,0);
  assert.equal(calendarWindow(data,new Date(2026,10,23,4)).visible,false);
});
test('calendar timestamps distinguish local wall time from UTC and reject invented dates',()=>{
  assert.equal(calendarTime('2026-11-23T04:00','local'),new Date(2026,10,23,4).getTime());
  assert.equal(calendarTime('2026-11-23T04:00:00Z','utc'),Date.UTC(2026,10,23,4));
  for(const [value,basis]of [['2026-02-30T04:00','local'],['2026-02-30T04:00Z','utc'],['2026-11-23T24:00','local'],['2026-11-23T04:00','unspecified'],['2026-11-23T04:00Z','local']])assert.equal(calendarTime(value,basis),null);
});
test('unknown activities and bonus parameters survive without being treated as calculable',()=>{
  const input=notice();input.category='new_event_kind';input.bonuses=[{type:'future.rule',params:{quantity:3,condition:'未知条件'},rawText:'新的奖励',support:'calculable'}];
  const result=feed([input]);assert.equal(calendarWindow(result,new Date(2026,10,24,12)).visible,true);
  assert.equal(result.events[0].category,'new_event_kind');assert.deepEqual(result.events[0].bonuses[0].params,{quantity:3,condition:'未知条件'});assert.equal(result.events[0].bonuses[0].support,'display_only');
  result.events[0].bonuses[0].params.quantity=5;assert.equal(input.bonuses[0].params.quantity,3);
});
test('empty, disabled and out-of-window feeds hide the banner while undated notices remain in the data',()=>{
  const now=new Date(2026,10,29,12);
  assert.equal(calendarWindow(feed([]),now).visible,false);
  assert.equal(calendarWindow({...feed([notice()]),enabled:false},now).visible,false);
  assert.equal(calendarWindow(feed([notice('12345678','2026-10-01T04:00','2026-10-08T03:59')]),now).visible,false);
  const undated=notice();undated.periods=[];const data=feed([undated]);assert.equal(data.events.length,1);assert.equal(calendarWindow(data,now).visible,false);
});

test('only weeks with activities are shown without shifting the two-week window',()=>{
  const now=new Date(2026,10,29,12);
  const current=calendarWindow(feed([notice()]),now);
  assert.deepEqual(current.visibleWeeks.map(w=>w.index),[0]);assert.equal(current.visibleWeeks[0].days.length,7);
  const upcoming=calendarWindow(feed([notice('12345678','2026-12-02T04:00','2026-12-04T03:59')]),now);
  assert.deepEqual(upcoming.visibleWeeks.map(w=>w.index),[1]);assert.equal(upcoming.visibleWeeks[0].days[0].key,'2026-11-30');
  assert.deepEqual(calendarWindow(feed([]),now).visibleWeeks,[]);
});
test('overlapping periods occupy separate lanes, clip across weeks and retain overflow entries',()=>{
  const data=feed(Array.from({length:5},(_,i)=>notice(String(12345678+i),'2026-11-27T04:00','2026-12-03T03:59')));
  const result=calendarWindow(data,new Date(2026,10,29,12));
  for(const week of result.weeks){assert.equal(week.segments.length,3);assert.equal(week.overflow.length,2);assert.equal(new Set(week.segments.map(s=>s.lane)).size,3);}
  assert.equal(result.weeks[0].segments[0].start,4);assert.equal(result.weeks[0].segments[0].end,7);
  assert.equal(result.weeks[1].segments[0].start,0);assert.equal(result.weeks[1].segments[0].end,3);
});
test('one malformed record cannot break valid events, and nonofficial links are rejected',()=>{
  const valid=notice();valid.periods.unshift(null,{startsAt:'invalid'});valid.bonuses=[null,{type:'unknown',rawText:'保留'}];
  const invalid=notice('12345679');invalid.source.url='https://example.com/untrusted';
  const data=feed([null,invalid,valid,{...notice('12345680'),title:{html:'bad'}}]);
  assert.equal(data.events.length,1);assert.equal(data.events[0].periods.length,1);assert.equal(data.events[0].bonuses.length,1);
  assert.equal(normalizeCalendarFeed({schemaVersion:2,events:[]}).enabled,false);
});
