import test from 'node:test';
import assert from 'node:assert/strict';
import {catalog,example,profile} from './helpers.mjs';
import {calendarBrief,EventCalendarView} from '../web/calendar-view.js';
import {calendarWindow,upcomingEventLabel} from '../web/core/calendar.js';
import {createGameViews,exhaustedExtras} from '../web/game-view.js';
import {createWeekViews} from '../web/week-view.js';
import {settingsIcon} from '../web/icons.js';
import {grade} from '../web/core/math.js';
import {trainingAdvice} from '../web/core/training-advice.js';
import {initialState} from '../web/core/storage.js';

test('the next event uses its own dated label and matching art, without fabricated icons',()=>{
  const view=Object.assign(Object.create(EventCalendarView.prototype),{e:value=>value.replaceAll('<','&lt;')});
  const entry=period('holiday','2026-12-21T04:00','2026-12-28T03:59');
  entry.event.title='「佳节2026」';
  const options={upcoming:true,now:new Date('2026-12-12T23:00')};
  const upcoming=view.briefEvent(entry,options);
  assert.match(upcoming,/下一场<time [^>]*data-tone="rose"[^>]*>2 周后<\/time>/);
  assert.match(upcoming,/title="12\/21 开始"/);
  assert.match(upcoming,/calendar-holiday\.png/);assert.match(upcoming,/>佳节2026</);
  const active=view.briefEvent(entry,{count:2});
  assert.match(active,/进行中/);assert.match(active,/\+1/);assert.doesNotMatch(active,/brief-date/);
  entry.event.title='未知企划<img>';
  assert.doesNotMatch(view.briefEvent(entry,options),/<img/);
});

const period=(id,start,end)=>({event:{id},period:{start:+new Date(start),end:+new Date(end),endsAt:end},key:id+start});

test('week-long previews count game weeks from Monday 04:00, including hidden and cross-year weeks',()=>{
  for(const end of ['2027-01-11T03:59','2027-01-11T03:59:59','2027-01-11T04:00','2027-01-18T03:59']){
    const entry=period('weekly','2027-01-04T04:00',end);
    const label=now=>upcomingEventLabel(entry.period,new Date(now));
    assert.equal(label('2026-12-20T10:00'),'3 周后');
    assert.equal(label('2026-12-28T03:59:59'),'2 周后');
    assert.equal(label('2026-12-28T04:00'),'下周');
    assert.equal(label('2027-01-04T03:59'),'下周');
  }
  const midweek=period('weekly','2026-12-16T10:00','2026-12-23T10:00');
  assert.equal(upcomingEventLabel(midweek.period,new Date('2026-12-14T04:00')),'本周');
});

test('short previews omit the local 04:00 rollover and keep other starting times',()=>{
  const view=Object.assign(Object.create(EventCalendarView.prototype),{e:String});
  const now=new Date('2026-12-12T18:00');
  for(const [name,start,end,expected] of [
    ['好眠日','2026-12-23T04:00','2026-12-26T03:59','12/23'],
    ['新月日','2026-12-13T04:00:00','2026-12-16T03:59:59','12/13'],
    ['早间企划','2026-12-13T04:01','2026-12-16T03:59:59','12/13 04:01'],
    ['夜间企划','2026-12-13T22:05','2026-12-16T03:59:59','12/13 22:05'],
    ['短期企划','2026-12-21T04:00','2026-12-28T03:58','12/21']
  ]){
    const entry=period(name,start,end);
    entry.event.title=name;
    const html=view.briefEvent(entry,{upcoming:true,now});
    assert.ok(html.includes('>'+expected+'</time>'));
    assert.ok(html.includes('title="'+expected+' 开始"'));
    assert.ok(html.includes('datetime="'+new Date(start).toISOString()+'"'));
  }
});

test('local seven-day events span DST changes while UTC durations use elapsed time',()=>{
  const original=process.env.TZ;
  try{
    process.env.TZ='America/New_York';
    const now=new Date('2026-03-01T11:00');
    const local=period('spring','2026-03-02T04:00','2026-03-09T03:59');
    assert.equal(upcomingEventLabel({...local.period,timeBasis:'local'},now),'下周');
    const utc=period('short','2026-03-02T09:00Z','2026-03-09T07:59Z');
    assert.equal(upcomingEventLabel({...utc.period,timeBasis:'utc'},now),'3/2');
  }finally{
    if(original==null)delete process.env.TZ;else process.env.TZ=original;
  }
});
test('compact calendar separates a running week, concurrent events and the nearest future announcement',()=>{
  const week=period('week','2026-12-07T04:00','2026-12-14T03:59:59');
  const past=period('past','2026-12-08T04:00','2026-12-11T03:59');
  const holiday=period('holiday','2026-12-21T04:00','2026-12-28T03:59');
  const moon=period('moon','2026-12-23T04:00','2026-12-26T03:59');
  const model={entries:[moon,past,holiday,week]};
  const at=date=>calendarBrief(model,new Date(date));
  assert.equal(at('2026-12-10T20:00').count,2);
  assert.deepEqual(at('2026-12-12T04:00'),{current:week,count:1,next:holiday});
  assert.equal(at('2026-12-14T03:59:59.900').current,week);
  assert.equal(at('2026-12-14T04:00').current,undefined);
  assert.equal(at('2026-12-28T03:59:59').current,holiday);
  assert.equal(at('2026-12-28T04:00').count,0);
});

test('the calendar still offers this week with no announcements',()=>{
  const now=new Date('2026-12-12T04:00');
  const model=calendarWindow({enabled:true,events:[]},now);
  assert.equal(model.weeks[0].days.length,7);
  assert.deepEqual(calendarBrief(model,now),{current:undefined,count:0,next:undefined});
});

test('the compact calendar keeps the dates and expands only weeks with events',()=>{
  const entry=period('holiday','2026-12-21T04:00','2026-12-28T03:59');
  const holiday={...entry.event,title:'「佳节2026」',periods:[entry.period]};
  const view=Object.assign(Object.create(EventCalendarView.prototype),{
    root:{},e:String,help:()=>'',feed:{enabled:true,events:[holiday]},
  });
  const toggleAt=instant=>{
    view.render(new Date(instant));
    return view.root.innerHTML.split('</button>')[0];
  };
  const upcoming=toggleAt('2026-12-14T04:00');
  assert.doesNotMatch(upcoming,/活动日历|brief-running/);
  assert.match(upcoming,/下一场.*下周.*佳节2026/);
  assert.match(view.root.innerHTML,/class="calendar-range">12\/21 — 12\/27</);
  assert.doesNotMatch(view.root.innerHTML,/<strong>本周<\/strong>/);
  assert.match(view.root.innerHTML,/<strong>下周<\/strong>/);
  assert.equal(view.root.innerHTML.match(/class="calendar-sheet"/g)?.length,1);
  assert.equal(view.root.innerHTML.match(/<small>一<\/small>/g)?.length,2);
  const running=toggleAt('2026-12-21T04:00');
  assert.match(running,/进行中.*佳节2026/);
  assert.doesNotMatch(running,/brief-next/);
  assert.match(view.root.innerHTML,/<strong>本周<\/strong>/);
  view.expanded=true;
  const empty=toggleAt('2026-12-28T04:00');
  assert.doesNotMatch(empty,/agenda-row|brief-running|brief-next|data-agenda-toggle|calendarFull/);
  assert.equal(view.expanded,false);
  assert.match(empty,/brief-days/);
  assert.match(empty,/aria-current="date"/);
});

test('expanded event weeks share a sheet and only the first row shows weekdays',()=>{
  const entry=period('holiday','2026-12-14T04:00','2026-12-28T03:59');
  const event={...entry.event,title:'「佳节2026」',periods:[entry.period]};
  const view=Object.assign(Object.create(EventCalendarView.prototype),{
    root:{},e:String,help:()=>'',expanded:true,feed:{enabled:true,events:[event]},
  });
  view.render(new Date('2026-12-16T12:00'));
  const expanded=view.root.innerHTML.split('id="calendarFull"')[1];
  assert.equal(expanded.match(/class="calendar-sheet"/g)?.length,1);
  assert.equal(expanded.match(/class="calendar-week-row"/g)?.length,2);
  assert.equal(expanded.match(/<small>一<\/small>/g)?.length,1);
  assert.equal(expanded.match(/data-calendar-entry=/g)?.length,2);
});

test('the planning notice shows only the last units consumed as extras, including mixed uses',()=>{
  const meal={ok:true,base:{milk:3,honey:7},extra:{milk:2,tail:4,leek:1},remaining:{milk:0,honey:0,tail:0,leek:7}};
  assert.deepEqual(exhaustedExtras(meal),[['milk',2],['tail',4]]);
  assert.deepEqual(exhaustedExtras({...meal,projected:true}),[['milk',2],['tail',4]]);
  assert.deepEqual(exhaustedExtras({...meal,cooked:true}),[]);
  assert.deepEqual(exhaustedExtras({...meal,ok:false}),[]);
  assert.deepEqual(exhaustedExtras(null),[]);
});

function context(state=initialState()){
  const empty=()=>'';
  const ctx={read:()=>({catalog,state,draft:example,teamType:'curry',currentTeamReport:{available:true,score:100}}),
    e:String,fmt:(n,d=0)=>n.toFixed(d),image:empty,monImage:empty,help:empty,number:empty,input:empty,
    button:(action,label,cls,extra)=>'<button data-action="'+action+'" '+extra+'>'+label+'</button>'};
  return ctx;
}
test('partner skill cards use base values and show help only when there is a detail',()=>{
  const state=initialState(),ctx=context(state);
  const card=id=>{
    const draft=profile(id,{skillLevel:3});
    const view=createGameViews({...ctx,read:()=>({...ctx.read(),draft}),
      checkbox:()=>'',select:()=>'',countInput:(id,label)=>label,help:text=>'('+text+')'});
    return view.profile(true).split('class="main-skill-card"')[1].split('class="section-caption"')[0];
  };
  const base=card('54');
  assert.match(base,/能量填充S.*393～1,570.*平均增加.*981\.5/);
  assert.doesNotMatch(base,/营地加成|main-skill-label/);
  assert.match(base,/主技能等级/);
  state.settings.areaBonus=75;
  assert.equal(card('54'),base);
  assert.doesNotMatch(card('25'),/营地加成|详情|\(\)/);
});

test('the verdict uses the selected level, the actual threshold and no invented score',()=>{
  const state=initialState(),ui=createGameViews(context(state));
  const current=grade(catalog,example,example.level);
  assert.match(ui.gradeSummary(current),/85\.6/);
  assert.match(ui.gradeSummary(current),/建议留用/);
  state.settings.threshold=90;
  assert.match(ui.gradeSummary(current),/低于留用线/);
  assert.match(ui.gradeSummary(grade(catalog,example,60)),/预览 Lv.60/);
  assert.match(ui.gradeSummary({level:40,available:true,score:null}),/按用途比较/);
  assert.match(ui.gradeSummary({level:40,available:false}),/待补资料/);
});

test('missing fields appear once across the training summary and advice, including preview requirements',()=>{
  const draft=catalog.profile({speciesId:'9',level:1,skillLevel:1});
  const ctx=context();
  const ui=createGameViews({...ctx,read:()=>({...ctx.read(),draft})});
  const advice=trainingAdvice(catalog,draft);
  const panel=level=>ui.gradeSummary(grade(catalog,draft,level),advice)+ui.trainingAdvice(advice);
  const current=panel(1);
  assert.equal(current.match(/缺少性格/g)?.length,1);
  assert.doesNotMatch(current,/补齐资料|待补资料/);
  assert.match(current,/data-dialog="trainingSkills"/);
  const preview=panel(60);
  assert.equal(preview.match(/缺少性格/g)?.length,1);
  assert.match(preview,/Lv\.50 副技能/);
});

test('box controls use the identity of the partner in their own card',()=>{
  const state=initialState();
  state.profiles=[profile('9'),profile('6')];
  const ctx=context(state);
  const view=createGameViews({...ctx,read:()=>({...ctx.read(),boxSearch:'',
    boxFilters:{specialties:[],berries:[],ingredients:[],minScore:null}})});
  const cards=[...view.box().matchAll(/<article class="partner-card".*?<\/article>/g)];
  assert.equal(cards.length,2);
  cards.forEach(([card],i)=>{
    const {id}=state.profiles[i];
    assert.equal(card.match(/data-action="view-profile" data-id="([^"]+)"/)?.[1],id);
    assert.equal(card.match(/data-eligible="([^"]+)"/)?.[1],id);
    assert.ok(card.includes('data-id="'+id+'" aria-haspopup="dialog"'));
    assert.match(card,/>管理<\/button>/);
  });
});

test('training uses the roster and opens read-only details before editing',()=>{
  const state=initialState(),partner=profile('157');
  state.profiles=[partner];
  const ui=createGameViews(context(state));
  const page=ui.trainingPage(partner,trainingAdvice(catalog,partner));
  assert.doesNotMatch(page,/切换伙伴|编辑资料/);
  assert.match(page,/查看资料/);
  assert.match(page,/评分与产出/);
  assert.match(page,/id="trainingGrade" class="assessment"/);
  const info=ui.partnerInfo(partner,false);
  assert.match(info,/data-action="edit-profile"/);
  assert.doesNotMatch(info,/class="partner-facts"/);
  assert.equal(info.match(/<dt>/g).length,6);
  assert.match(info,/Lv\.10<\/small><span>帮忙速度S<\/span><b>\+7%<\/b>/);
  assert.match(info,/持有上限提升L<\/span><b>\+18<\/b>/);
  assert.doesNotMatch(info,/<input|<select|评分/);
  assert.doesNotMatch(page,/mini-route/);
  assert.match(page,/<dt>培养建议<\/dt>.*<dt>下一步<\/dt>/);
  assert.match(page,/技能强化.*training-preview/);
});

test('team comparison keeps one detail view and rechecks current membership after applying another plan',()=>{
  const state=initialState();
  state.profiles=['9','6','181'].map(id=>profile(id));
  const teams=state.profiles.map((p,i)=>({ids:[p.id],members:[{profile:p}],score:120-i*10,
    berryEnergy:10,skillEnergy:20,cookingEnergy:70,ingredients:{},cooking:{meals:[]}}));
  state.currentTeam=teams[2].ids;
  const ui=createGameViews(context(state));
  const second=ui.teamResults({teams},1);
  assert.equal(second.match(/data-team-choice=/g).length,3);
  assert.equal(second.match(/id="chosenTeam"/g).length,1);
  assert.match(second,/data-team-choice="1" aria-pressed="true"/);
  assert.match(second,/data-index="1">设为当前队伍/);
  assert.match(second,/\+10/);
  assert.match(second,/换上.*喷火龙/);
  state.currentTeam=teams[1].ids;
  const applied=ui.teamResults({teams},1,true);
  assert.match(applied,/data-index="1" disabled>已是当前队伍/);
  assert.doesNotMatch(applied,/class="team-swaps"/);
  assert.match(applied,/class="team-breakdown" open/);
});

test('an empty roster retains five slots and a usable meal goal even with a legacy preference',()=>{
  const state=initialState(),ctx=context(state);
  state.settings.teamMode='berries';
  const ui=createGameViews({...ctx,read:()=>({...ctx.read(),currentTeamReport:null,locked:new Set()}),
    select:()=>'',recipeChoices:()=>[],checkbox:()=>'',countInput:()=>''});
  const empty=ui.team('');
  assert.equal(empty.match(/class="member-empty"/g).length,5);
  assert.doesNotMatch(empty,/current-team-caption|recommend-modes|team-mode/);
  assert.match(empty,/team-dish.*咖哩／浓汤.*目标料理.*未指定.*data-picker="targetRecipe"/);
  assert.doesNotMatch(empty,/teamGoals|位置 6|data-picker="member5"/);
  state.profiles=[profile('9')];
  const withPartners=ui.team('');
  assert.match(withPartners,/class="tool-action" data-dialog="teamLocks"[^>]*>锁定伙伴<\/button>/);
});

test('the team dish and target are plain text with a separate direct picker',()=>{
  const state=initialState(),ctx=context(state);
  const ui=createGameViews({...ctx,read:()=>({...ctx.read(),teamType:'salad',teamTarget:'CONTRARY_CHOCOLATE_MEAT_SALAD',locked:new Set()}),
    select:(id,label,items,value,options)=>{
      if(id==='targetRecipe'){
        assert.ok(options.hidden);
        assert.equal(value,'CONTRARY_CHOCOLATE_MEAT_SALAD');
        assert.equal(items[0].id,'');
      }
      return '';
    },recipeChoices:()=>[],checkbox:()=>'',countInput:()=>''});
  const name=catalog.recipes.get('CONTRARY_CHOCOLATE_MEAT_SALAD').name;
  const entry=ui.team('').split('class="team-meal-goal"')[1].split('</button>')[0];
  const [summary,edit]=entry.split('<button');
  assert.match(summary,/沙拉.*目标料理/);
  assert.ok(summary.includes('<span class="team-goal-name">'+name+'</span>'));
  assert.doesNotMatch(summary,/未指定/);
  assert.match(edit,/data-picker="targetRecipe"/);
  assert.ok(edit.includes('aria-label="修改目标料理，'+name+'"'));
});

test('the team header owns energy and the GO Plus+ dialog owns the friendship controls',()=>{
  const state=initialState(),ctx=context(state);
  state.profiles=[profile('9')];
  Object.assign(state.settings,{goPlusEnabled:true,goPlusLevel:19});
  const ui=createGameViews({...ctx,read:()=>({...ctx.read(),locked:new Set(['p-9'])}),
    select:()=>'',recipeChoices:()=>[],checkbox:id=>'<input id="'+id+'">',
    countInput:(id,label,value)=>'<input id="'+id+'" value="'+value+'">'});
  const html=ui.team('');
  const [page,dialogs]=html.split('<dialog id="teamLocks"');
  assert.ok(page.indexOf('current-team-energy')<page.indexOf('current-team-slots'));
  assert.match(page,/本周队伍.*100<\/strong><small>总能量 \/ 日/);
  assert.equal(page.match(/data-picker="member\d"/g).length,5);
  assert.match(page,/data-picker="member4".*data-dialog="teamPlus".*GO Plus\+<\/span>.*皮卡丘.*<small class="plus-level">友好度 19<\/small>.*team-options/);
  assert.match(page,/team-options.*data-picker="targetRecipe".*team-commands.*锁定伙伴 · 1.*推荐队伍/);
  assert.doesNotMatch(page,/id="goPlus(Enabled|Level)"/);
  assert.match(dialogs,/id="teamPlus".*id="goPlusEnabled".*id="goPlusLevel" value="19"/);
  state.settings.goPlusEnabled=false;
  const paused=ui.team('');
  assert.match(paused,/aria-label="GO Plus\+，睡帽皮卡丘，未启用"/);
  assert.match(paused,/GO Plus\+<\/span>.*<small>未启用<\/small>/);
  assert.match(paused,/id="plusFriendship" disabled>.*id="goPlusLevel" value="19"/);
  assert.doesNotMatch(paused,/class="plus-level"/);
});

test('the island graphic and weekly editor remain separate accessible controls',()=>{
  const html=createWeekViews(context()).summary();
  assert.match(html,/data-page="islands" aria-label="岛屿管理"/);
  assert.match(html,/data-dialog="weekDialog" aria-label="编辑本周小岛"/);
  assert.ok(html.split('</button>')[0].includes(settingsIcon));
  assert.doesNotMatch(html,/week-camp/);
  const state=initialState();
  state.settings.goodCamp=true;
  const active=createWeekViews({...context(state),image:(path,alt,cls)=>'<img class="'+cls+'" src="'+path+'">'}).summary();
  assert.match(active,/class="week-bonus"><b[^>]*>[^<]+<\/b><span class="week-camp"[^>]*><img class="week-camp-badge"/);
  assert.match(active,/aria-label="编辑本周小岛，好露营券生效"/);
  assert.doesNotMatch(active.replace(/<[^>]*>/g,''),/好露营券|\d+\/\d+\s*–/);
  state.week.key='';
  assert.match(createWeekViews(context(state)).summary(),/本周待更新/);
});

test('bonus controls remain independent and the active island reflects the current settings',()=>{
  const state=initialState();state.settings.areaBonus=60;
  state.islands.cyan={areaBonus:25,currentTeam:[],favorites:[]};
  const html=createWeekViews(context(state)).page();
  assert.match(html,/data-bonus-toggle="greengrass".*?<b>\+60%<\/b>/);
  assert.match(html,/data-bonus-toggle="cyan".*?<b>\+25%<\/b>/);
  const ids=Array.from(html.matchAll(/aria-controls="(bonusEditor-[^"]+)"/g),m=>m[1]);
  assert.equal(ids.length,new Set(ids).size);
  for(const id of ids)assert.ok(html.includes('id="'+id+'" hidden'));
});
