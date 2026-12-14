import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { normalizeCalendarFeed,calendarWindow,calendarTime,calendarIcon,calendarEventAppearance,calendarArticleBlocks,isCalendarActivity } from '../web/core/calendar.js';
import { refreshOfficialCalendar,CalendarAdminTransport } from '../web/core/calendar-sync.js';
import {activeTeamRules} from '../web/core/team-event-rules.js';

test('calendar management keeps the browser global receiver for native fetch on read and CSRF-protected save',async()=>{
  const original=globalThis.fetch,calls=[],next={schemaVersion:1,revision:2,events:[]};
  globalThis.fetch=async function(path,options){
    if(this!==globalThis)throw new TypeError("Failed to execute 'fetch' on 'Window': Illegal invocation");
    calls.push({path,options});return {ok:true,json:async()=>path==='api/csrf'?{token:'test-token',headerName:'X-XSRF-TOKEN'}:next};
  };
  try{
    const transport=new CalendarAdminTransport();
    assert.deepEqual(await transport.read(),next);
    assert.deepEqual(await transport.save('12345678',{revision:1,reset:true}),next);
    assert.deepEqual(calls.map(call=>call.path),['api/calendar/manage','api/csrf','api/calendar/manage/12345678']);
    assert.equal(calls[2].options.headers['X-XSRF-TOKEN'],'test-token');
  }finally{globalThis.fetch=original;}
});

test('administrator activity corrections send the revision and CSRF without changing the source identity',async()=>{
  const calls=[],next={schemaVersion:1,revision:3,events:[]};
  const transport=new CalendarAdminTransport(async(path,options)=>{calls.push({path,options});return {ok:true,json:async()=>path==='api/csrf'?{token:'test-token',headerName:'X-XSRF-TOKEN'}:next};});
  const patch={revision:2,sourceHash:'source-hash',title:'修正名称',hidden:false,overridePeriods:false,periods:[]};
  assert.deepEqual(await transport.save('12345678',patch),next);
  assert.equal(calls[1].path,'api/calendar/manage/12345678');assert.equal(calls[1].options.method,'PUT');assert.equal(calls[1].options.headers['X-XSRF-TOKEN'],'test-token');
  assert.deepEqual(JSON.parse(calls[1].options.body),patch);assert.equal(calls[1].options.credentials,'same-origin');
  const rejected=new CalendarAdminTransport(async()=>({ok:false,json:async()=>({message:'活动已被修改，请刷新后重新编辑'})}));
  await assert.rejects(()=>rejected.read(),/活动已被修改/);
  const unavailable=new CalendarAdminTransport(async path=>path==='api/csrf'?{ok:true,json:async()=>({})}:{ok:false,json:async()=>{throw new Error('invalid response');}});
  await assert.rejects(()=>unavailable.read(),/活动读取失败/);
  await assert.rejects(()=>unavailable.save('12345678',patch),/活动修正保存失败/);
});

test('manual announcement sync sends CSRF and follows a pending refresh until new content arrives',async()=>{
  const calls=[],updates=[];
  const pending={schemaVersion:1,enabled:true,status:'refreshing',events:[]};
  const ready={...pending,status:'ready',events:[{id:'12345678'}]};
  const replies=[{token:'test-token',headerName:'X-XSRF-TOKEN'},pending,pending,ready];
  const result=await refreshOfficialCalendar({
    fetchImpl:async(path,options)=>{calls.push({path,options});return {ok:true,json:async()=>replies.shift()};},
    onUpdate:data=>updates.push(data),pause:async()=>{}
  });
  assert.equal(calls[1].path,'api/calendar/refresh');assert.equal(calls[1].options.method,'POST');
  assert.equal(calls[1].options.headers['X-XSRF-TOKEN'],'test-token');
  assert.ok(calls.every(call=>call.options.credentials==='same-origin'&&call.options.cache==='no-store'));
  assert.equal(calls.filter(call=>call.path==='api/calendar/refresh').length,1);
  assert.equal(calls.at(-1).path,'api/calendar');assert.deepEqual(result,ready);assert.deepEqual(updates,[pending,pending,ready]);
});

test('manual announcement sync reports denied requests and preserves cached data on failed refreshes',async()=>{
  const deniedUpdates=[];let count=0;
  await assert.rejects(()=>refreshOfficialCalendar({fetchImpl:async()=>++count===1?{ok:true,json:async()=>({token:'test',headerName:'X-XSRF-TOKEN'})}:{ok:false,json:async()=>({message:'需要管理员权限'})},onUpdate:data=>deniedUpdates.push(data)}),/需要管理员权限/);
  assert.deepEqual(deniedUpdates,[]);
  const cached={schemaVersion:1,enabled:true,status:'stale',events:[{id:'12345678'}]};count=0;
  const result=await refreshOfficialCalendar({fetchImpl:async()=>({ok:true,json:async()=>++count===1?{}:cached}),pause:async()=>assert.fail('A completed failed refresh should not keep polling.')});
  assert.deepEqual(result,cached);
});

const notice=(id='12345678',start='2026-11-23T04:00',end='2026-11-30T03:59:59')=>({id,title:'测试活动',category:'event',source:{url:'https://www.pokemonsleep.net/zh/news/'+id+'/'},periods:[{id:'main',startsAt:start,endsAt:end,timeBasis:'local'}]});
const feed=events=>normalizeCalendarFeed({schemaVersion:1,enabled:true,events});

test('calendar excludes sales bundles and information posts while retaining events and future activity kinds',()=>{
  const bundle={...notice('12345679'),title:'新月日限定包vol.20',category:'information'};
  const mislabeled={...notice('12345680'),title:'新月日限定包vol.20',category:'event'};
  const information={...notice('12345681'),title:'宝可梦登场公告',category:'information'};
  assert.equal(isCalendarActivity(bundle),false);assert.equal(isCalendarActivity(mislabeled),false);
  assert.deepEqual(feed([bundle,mislabeled,information,notice()]).events.map(event=>event.id),['12345678']);
  assert.equal(isCalendarActivity({...notice(),category:'campaign'}),true);
  assert.equal(isCalendarActivity({...notice(),category:'future_event_kind'}),true);
});

test('original notices distinguish section headings, grouped lists and footnotes without rewriting the text',()=>{
  const blocks=calendarArticleBlocks('概要\n\n原文段落。\n獎勵\n【所有日子】\n・ 食材獲得量提升。\n\n· 睡眠EXP增加。\n※ 原文注意事項。\n1. 首項\n2. 次項\n5. 原文第五項\n<script>只是文字</script>');
  assert.deepEqual(blocks.slice(0,4),[{type:'heading',text:'概要'},{type:'paragraph',text:'原文段落。'},{type:'heading',text:'獎勵'},{type:'heading',text:'【所有日子】'}]);
  assert.deepEqual(blocks[4],{type:'unordered',items:['食材獲得量提升。','睡眠EXP增加。']});assert.equal(blocks[5].type,'note');
  assert.deepEqual(blocks[6],{type:'ordered',start:1,items:['首項','次項']});assert.deepEqual(blocks[7],{type:'ordered',start:5,items:['原文第五項']});
  assert.equal(blocks[8].text,'<script>只是文字</script>');assert.deepEqual(calendarArticleBlocks(null),[]);
});

test('known events use uniformly sized badges and collaborations have no preset',()=>{
  assert.equal(calendarIcon({title:'未来的新活动',icon:'https://elsewhere.example/icon.svg'}),'');
  assert.equal(calendarIcon({title:'「寶可夢動畫合作週」'}),'');
  const icons = [
    ['第41次「好眠日」', 'good-sleep'],
    ['第20次「新月日」', 'new-moon'],
    ['「强化发动！技能周vol.4」', 'skill-week'],
    ['「梦之碎片增量周vol.3」', 'shards'],
    ['「备料周vol.1」', 'ingredients'],
    ['「分量加大！料理周vol.3」', 'cooking'],
    ['「来什么都吃光光！大餐周vol.1」', 'cooking'],
    ['「佳节2026：梦之碎片倍增研究」', 'holiday'],
    ['「佳節2025」', 'holiday'],
    ['「新年2026」', 'new-year'],
    ['「情人節2026」', 'valentine'],
    ['Pokémon Day紀念企畫vol.1', 'pokemon-day'],
    ['「春日嘉年華2026」', 'spring'],
    ['「夏日嘉年华2026」', 'summer'],
    ['3周年纪念嘉年华', 'anniversary'],
    ['萬聖節2026：糖果倍增研究', 'halloween'],
    ['「果實纍纍！樹果週vol.2」', 'berries'],
    ['寶可夢快快長大週vol.6', 'growth'],
    ['「寶可夢機率提升週（技能）vol.1」', 'rate-up'],
    ['「奇跡快照任務（迷你）」', 'photo'],
    ['「秘境研究！追尋超夢吧」', 'research'],
    ['「拉帝欧斯与心之水滴」', 'research'],
  ];
  for(const [title, name] of icons) {
    const icon = calendarIcon({title});
    assert.equal(icon, `img/misc/calendar-${name}.png`, title);
    const png = readFileSync(new URL(`../web/${icon}`, import.meta.url));
    // The PNG IHDR chunk stores its width and height at these offsets.
    assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [256, 256], title);
  }
});

test('calendar uses four game weeks including the current week and cross-year windows',()=>{
  const result=calendarWindow(feed([notice()]),new Date(2026,10,29,12));
  assert.equal(result.visible,true);assert.equal(result.days.length,28);assert.equal(result.weeks.length,4);assert.equal(result.days[0].key,'2026-11-23');assert.equal(result.days.at(-1).key,'2026-12-20');
  const crossing=calendarWindow(feed([]),new Date(2026,11,31,12));
  assert.equal(crossing.days[0].key,'2026-12-28');assert.equal(crossing.days.at(-1).key,'2027-01-24');
});

test('event series keep their color across title variants and categories',()=>{
  const holiday=calendarEventAppearance({title:'「佳节2026：梦之碎片倍增研究」',category:'event'});
  assert.equal(holiday.tone,'rose');
  assert.deepEqual(calendarEventAppearance({title:'佳節2025',category:'campaign'}),holiday);
  assert.equal(calendarEventAppearance({title:'Pokémon Day纪念企划',category:'campaign'}).tone,'teal');
  assert.equal(calendarEventAppearance({title:'强化发动！技能周vol.4',category:'campaign'}).tone,'blue');
  assert.equal(calendarEventAppearance({title:'第20次「新月日」',category:'event'}).tone,'violet');
  assert.deepEqual(calendarEventAppearance({title:'寶可夢動畫合作週',category:'campaign'}),{icon:'',tone:'green'});
});
test('Monday 04:00 rollover and exclusive ends do not add an extra Monday to a weekly event',()=>{
  const data=feed([notice('12345678','2026-11-16T04:00','2026-11-23T04:00')]);
  const before=calendarWindow(data,new Date(2026,10,23,3,59));
  assert.equal(before.visible,true);assert.equal(before.weeks[0].segments[0].end,7);assert.equal(before.weeks[1].segments.length,0);
  assert.equal(calendarWindow(data,new Date(2026,10,23,4)).entries.length,0);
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
  assert.deepEqual(activeTeamRules(result,'greengrass',new Date(2026,10,24,12)).effects,{});
  result.events[0].bonuses[0].params.quantity=5;assert.equal(input.bonuses[0].params.quantity,3);
});
test('team event modifiers apply during the confirmed period and take the largest overlapping value',()=>{
  const event=notice('12345678','2026-12-07T04:00','2026-12-14T03:59:59');
  const rule={id:'skill-week',label:'技能周',specialties:['Skills','All'],islands:[],periods:event.periods,modifiers:[
    {type:'skillTriggerMultiplier',value:1.5},{type:'skillLevelBonus',value:3},{type:'unknown',value:12}
  ]};
  const overlap={...rule,id:'overlap',islands:['greengrass'],specialties:['Skills'],modifiers:[
    {type:'skillTriggerMultiplier',value:1.7},{type:'skillLevelBonus',value:2}
  ]};
  const data=feed([{...event,teamRules:[rule,overlap,{...rule,specialties:['Berries'],modifiers:[{type:'skillLevelBonus',value:'3'}]}]}]);
  assert.deepEqual(activeTeamRules(data,'greengrass',new Date(2026,11,7,3,59,59)).effects,{});
  const applied=activeTeamRules(data,'greengrass',new Date(2026,11,7,4));
  assert.deepEqual(applied,{effects:{Skills:{skillTriggerMultiplier:1.7,skillLevelBonus:3},All:{skillTriggerMultiplier:1.5,skillLevelBonus:3}},labels:['技能周']});
  assert.equal(activeTeamRules(data,'taupe',new Date(2026,11,14,3,59,59,999)).effects.Skills.skillTriggerMultiplier,1.5);
  assert.deepEqual(activeTeamRules(data,'taupe',new Date(2026,11,14,4)).effects,{});
});
test('an empty calendar retains the summary dates without any expanded weeks',()=>{
  const now=new Date(2026,10,29,12);
  const empty=calendarWindow(feed([]),now);
  assert.equal(empty.visible,true);
  assert.equal(empty.weeks[0].days.length,7);
  assert.deepEqual(empty.visibleWeeks,[]);
  assert.equal(calendarWindow({...feed([notice()]),enabled:false},now).visible,false);
  assert.equal(calendarWindow(feed([notice('12345678','2026-10-01T04:00','2026-10-08T03:59')]),now).entries.length,0);
  const undated=notice();undated.periods=[];const data=feed([undated]);assert.equal(data.events.length,1);assert.equal(calendarWindow(data,now).entries.length,0);assert.equal(calendarWindow(data,now).visible,true);
});

test('only weeks with activity bars expand and their original week numbers are preserved',()=>{
  const now=new Date(2026,10,29,12);
  const current=calendarWindow(feed([notice()]),now);
  assert.deepEqual(current.visibleWeeks.map(w=>w.index),[0]);assert.equal(current.visibleWeeks[0].days.length,7);
  const upcoming=calendarWindow(feed([notice('12345678','2026-12-02T04:00','2026-12-04T03:59')]),now);
  assert.deepEqual(upcoming.visibleWeeks.map(w=>w.index),[1]);assert.equal(upcoming.visibleWeeks[0].days[0].key,'2026-11-30');
  const later=calendarWindow(feed([notice('12345679','2026-12-09T04:00','2026-12-16T04:00')]),now);
  assert.deepEqual(later.visibleWeeks.map(w=>w.index),[2,3]);
  assert.equal(calendarWindow(feed([notice('12345680','2026-12-21T04:00','2026-12-23T04:00')]),now).entries.length,0);
  const overflow=calendarWindow(feed([notice()]),now,0);
  assert.equal(overflow.visibleWeeks[0].overflow.length,1);
});
test('overlapping periods occupy separate lanes, clip across weeks and retain overflow entries',()=>{
  const data=feed(Array.from({length:5},(_,i)=>notice(String(12345678+i),'2026-11-27T04:00','2026-12-03T03:59')));
  const result=calendarWindow(data,new Date(2026,10,29,12));
  for(const week of result.visibleWeeks){assert.equal(week.segments.length,3);assert.equal(week.overflow.length,2);assert.equal(new Set(week.segments.map(s=>s.lane)).size,3);}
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
