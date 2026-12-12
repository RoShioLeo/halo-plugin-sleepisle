import test from 'node:test';
import assert from 'node:assert/strict';
import {catalog,profile,MemoryStorage} from './helpers.mjs';
import {Store,initialState,validateState} from '../web/core/storage.js';
import {cookingTimeAt,inventoryTime,nextMealPreparation,previousMealTime,preparationState,preparationTiming,planningPreparation,rebasePreparation,savedPreparation} from '../web/core/preparation.js';
import {selectSingleMeal,saveSingleMeal,replaceSingleMeal,materializeSingleMeal,needsNewMeal} from '../web/core/single-meal.js';
import {currentForecast,projectedInventory} from '../web/core/week.js';
import {mealWindow,previousMealWindow,completedMealSlots,localMealSlot,localMealTime} from '../web/core/meal-planner.js';
import {refreshMealSelection} from '../web/core/meal-selection.js';

function setup(){
  const state=initialState(),member=profile('9');state.profiles=[member];state.currentTeam=[member.id];
  state.dishType='dessert';state.settings.basePot=15;return state;
}
const now=()=>new Date(2026,10,30,7,30);

test('late cooking resolves only the preceding slot, including dinner on either side of midnight',()=>{
  const state=setup();
  for(const [nowAt,clock,expected] of [
    ['2026-12-12T12:00','11:59','2026-12-12T11:59'],
    ['2026-12-12T18:00','12:00','2026-12-12T12:00'],
    ['2026-12-13T02:05','17:50','2026-12-12T17:50'],
    ['2026-12-14T04:00','23:20','2026-12-13T23:20'],
    ['2026-12-14T05:10','03:59','2026-12-14T03:59']
  ]){
    const at=new Date(nowAt),forecastAt=cookingTimeAt(clock,at);
    assert.equal(forecastAt,new Date(expected).toISOString());
    const timing=preparationTiming(state,{forecastAt},at);
    assert.equal(timing.previousMeal,true);assert.equal(timing.future,false);assert.equal(timing.hours,0);
    assert.equal(mealWindow(timing.at).key,previousMealWindow(at).key);
    assert.equal(preparationTiming(state,{},at).previousMeal,false);
    assert.equal(preparationTiming(state,{forecastAt:nextMealPreparation(at).at},at).laterMeal,true);
  }
  state.settings.mealHours=[9,13,1];
  assert.equal(previousMealTime(state,new Date('2026-12-14T04:00')),new Date('2026-12-14T01:00').toISOString());
  assert.equal(previousMealTime(state,new Date('2026-12-14T03:59')),new Date('2026-12-13T13:00').toISOString());
});

test('an earlier dinner uses its Sunday pot, zero projected gains and a separate real confirmation time',async()=>{
  const state=setup(),at=new Date('2026-12-14T05:25'),previous=new Date('2026-12-13T23:15');
  state.inventory={milk:38};state.inventoryRecordedAt=new Date('2026-12-13T15:00').toISOString();
  const draft={forecastAt:cookingTimeAt('23:15',at)};
  const options={recipeId:'WARM_MOOMOO_MILK',...planningPreparation(catalog,state,draft,at)};
  assert.equal(options.hours,0);assert.equal(options.forecastAt,null);assert.equal(options.previousAt,previous.toISOString());
  const result=selectSingleMeal(catalog,state,options,at);
  assert.equal(result.capacity.total,30);
  replaceSingleMeal(catalog,state,result,options,at);
  const storage=new MemoryStorage();storage.setItem('late',JSON.stringify(state));
  const store=new Store(catalog,storage,'late'),saved=store.load().mealPlanning;
  assert.equal(saved.createdAt,at.toISOString());assert.equal(saved.slot,mealWindow(previous).key);
  assert.equal(saved.previousAt,previous.toISOString());assert.equal(saved.forecastAt,undefined);
  assert.equal(previousMealTime(store.load(),at),saved.previousAt);
  assert.equal(preparationTiming(state,savedPreparation(saved,at),at).at.toISOString(),saved.previousAt);
  const updated=await store.applyInventory(0,[{id:'milk',quantity:29}],'low',{now:at});
  const shortage=materializeSingleMeal(catalog,updated,updated.mealPlanning,at);
  assert.equal(shortage.ok,false);assert.ok(!shortage.projected);
  assert.deepEqual(updated.mealPlanning.used,saved.used);assert.equal(updated.inventory.milk,29);
  const refreshed=await store.applyInventory(updated.revision,[{id:'milk',quantity:38}],'enough',{now:at});
  const meal=materializeSingleMeal(catalog,refreshed,refreshed.mealPlanning,at);
  const done=await store.confirmMeal(refreshed.revision,meal,at);
  assert.deepEqual(done.inventory,{milk:8});assert.equal(done.meals[0].slot,saved.slot);assert.equal(done.meals[0].time,at.toISOString());
  assert.deepEqual(await store.confirmMeal(done.revision,meal,at),done);
  assert.equal(previousMealTime(done,at),null);assert.equal(preparationTiming(done,{},at).previousMealDone,true);
  assert.equal(preparationTiming(done,{},at).currentMealDone,false);
  assert.throws(()=>planningPreparation(catalog,done,draft,at),/已确认/);
  assert.throws(()=>saveSingleMeal(catalog,done,result,options,at),/上一餐/);
  assert.ok(Date.parse(cookingTimeAt('23:15',at,completedMealSlots(done)))>at);
  assert.equal(preparationTiming(done,{},at).at.getTime(),at.getTime());
  for(const change of [{hours:1},{forecastAt:at.toISOString()},{previousAt:'bad'},{previousAt:new Date('2026-12-14T08:00').toISOString()},{previousAt:new Date('2026-12-13T16:00').toISOString()}]){
    assert.throws(()=>validateState(catalog,{...state,mealPlanning:{...saved,...change}}),/上一餐/);
  }
});

test('refreshing a bag keeps a deliberately planned automatic meal after the slot changes',()=>{
  const before=setup(),start=new Date('2026-12-12T17:47'),nowAt=new Date('2026-12-12T18:02');
  before.inventory={milk:30};
  const request={recipeId:'auto',hours:0};
  replaceSingleMeal(catalog,before,selectSingleMeal(catalog,before,request,start),request,start);
  const next=structuredClone(before);next.inventory={milk:1,apple:40};next.inventoryRecordedAt=nowAt.toISOString();
  refreshMealSelection(catalog,before,next,nowAt);
  assert.deepEqual(next.mealPlanning,before.mealPlanning);
  assert.equal(needsNewMeal(next,nowAt),false);
  assert.equal(savedPreparation(next.mealPlanning,nowAt).forecastAt,start.toISOString());
  assert.equal(materializeSingleMeal(catalog,next,next.mealPlanning,nowAt).ok,false);
  next.completedMeal=mealWindow(nowAt).key;
  assert.equal(preparationTiming(next,savedPreparation(next.mealPlanning,nowAt),nowAt).previousMeal,true);
  next.meals=[{slot:mealWindow(start).key}];
  assert.equal(previousMealTime(next,nowAt),null);
});

test('the selected cooking minute uses the recorded bag, including time already elapsed',()=>{
  const state=setup(),at=new Date(2026,10,30,11,0,45);
  state.inventoryRecordedAt=new Date(2026,10,30,8).toISOString();
  const forecastAt=cookingTimeAt('11:35',at);
  assert.equal(forecastAt,new Date(2026,10,30,11,35).toISOString());
  const timing=preparationTiming(state,{forecastAt},at);
  assert.equal(timing.hours,215/60);
  assert.equal(timing.laterMeal,false);
  assert.equal(cookingTimeAt('11:00',at),at.toISOString());
  assert.throws(()=>cookingTimeAt('24:00',at),/料理时间/);
  assert.throws(()=>cookingTimeAt('',at),/料理时间/);
});
test('the same unconfirmed meal can be finished in another time zone without reopening it on return',async()=>{
  const original=process.env.TZ;
  try{
    process.env.TZ='Asia/Shanghai';
    const state=setup(),at=new Date('2026-12-12T18:15:00+08:00');
    state.inventory={milk:35};
    const draft={forecastAt:cookingTimeAt('17:05',at)};
    const request={recipeId:'WARM_MOOMOO_MILK',...planningPreparation(catalog,state,draft,at)};
    replaceSingleMeal(catalog,state,selectSingleMeal(catalog,state,request,at),request,at);
    const slot=state.mealPlanning.slot;
    assert.equal(state.mealPlanning.slotOffset,-480);
    const storage=new MemoryStorage();storage.setItem('zones',JSON.stringify(state));
    process.env.TZ='Asia/Bangkok';
    const store=new Store(catalog,storage,'zones'),shifted=store.load(),plan=shifted.mealPlanning;
    assert.equal(mealWindow(at).label,'午餐');assert.equal(localMealSlot(plan),mealWindow(at).key);
    assert.equal(localMealTime(plan),new Date('2026-12-12T17:05:00+07:00').toISOString());
    assert.equal(needsNewMeal(shifted,at),false);
    const done=await store.confirmMeal(0,materializeSingleMeal(catalog,shifted,plan,at),at);
    assert.equal(done.meals[0].time,at.toISOString());assert.equal(done.inventory.milk,20);
    process.env.TZ='Asia/Shanghai';
    const restored=store.load();
    assert.deepEqual([...completedMealSlots(restored)],[slot]);
    assert.equal(previousMealTime(restored,at),null);
    assert.equal(preparationTiming(restored,{},at).currentMealDone,false);
    const legacy={...plan};delete legacy.slotOffset;
    assert.equal(localMealSlot(legacy),legacy.slot);
    assert.throws(()=>validateState(catalog,{...state,mealPlanning:{...plan,slotOffset:-845}}),/餐次时区/);
  }finally{
    if(original==null)delete process.env.TZ;else process.env.TZ=original;
  }
});

test('a cooking clock can cross midnight and still belong to the ongoing dinner',()=>{
  const at=new Date(2026,10,30,23,45),state=setup();
  state.inventoryRecordedAt=new Date(2026,10,30,23,30).toISOString();
  const forecastAt=cookingTimeAt('00:15',at);
  assert.equal(forecastAt,new Date(2026,11,1,0,15).toISOString());
  const timing=preparationTiming(state,{forecastAt},at);
  assert.equal(timing.hours,.75);
  assert.equal(timing.laterMeal,false);
  assert.equal(mealWindow(timing.at).label,'晚餐');
});

test('prepare next meal skips the current meal and uses the saved meal hours',()=>{
  const next=nextMealPreparation(now());assert.equal(next.hours,4.5);assert.equal(next.label,'午餐');assert.equal(new Date(next.at).getHours(),12);
  const custom=nextMealPreparation(now(),[9,13,20]);assert.equal(custom.hours,5.5);assert.equal(new Date(custom.at).getHours(),13);
  const midnight=nextMealPreparation(new Date(2026,10,30,1,30),[8,12,1]);assert.equal(midnight.hours,6.5);assert.equal(midnight.label,'早餐');
  const rounded=nextMealPreparation(new Date(2026,10,30,7,18));assert.equal(rounded.hours,4.5);assert.equal(new Date(rounded.at).getHours(),12);
  const near=nextMealPreparation(new Date(2026,10,30,11,59));assert.equal(near.hours,.5);
});
test('zero hours uses the actual bag; preparation adds estimated supply before selecting a dish',()=>{
  const state=setup(),before=structuredClone(state),options={hours:12};
  assert.equal(selectSingleMeal(catalog,state),null);
  const future=selectSingleMeal(catalog,state,options,now());assert.ok(future.ok);assert.ok(future.usedQuantity>0);
  const projected=projectedInventory(state.inventory,currentForecast(catalog,state),12);
  for(const [id,n]of Object.entries(future.used))assert.ok(n<=(projected.inventory[id]||0));
  assert.deepEqual(state,before);
});
test('current and next meals use the same recorded bag as the start of their supply estimate',()=>{
  const state=setup(),recorded=new Date(2026,10,30,8),planningAt=new Date(2026,10,30,11);
  state.inventory={milk:1};
  state.inventoryRecordedAt=recorded.toISOString();
  const recipeId='WARM_MOOMOO_MILK';
  const current={recipeId,...planningPreparation(catalog,state,{},planningAt)};
  const next=nextMealPreparation(planningAt,state.settings.mealHours,new Set(),state);
  const future={recipeId,...planningPreparation(catalog,state,{forecastAt:next.at},planningAt)};
  assert.equal(current.hours,3);
  assert.equal(current.forecastAt,planningAt.toISOString());
  assert.equal(next.hours,4);
  assert.equal(future.hours,4);
  assert.ok(selectSingleMeal(catalog,state,current,planningAt).ok);
  assert.ok(selectSingleMeal(catalog,state,future,planningAt).ok);
  const actual={recipeId,...planningPreparation(catalog,state,{hours:0},planningAt)};
  const result=selectSingleMeal(catalog,state,actual,planningAt);
  assert.equal(result.ok,false);
  state.mealPlanning=saveSingleMeal(catalog,state,result,actual,planningAt,'actual');
  assert.equal(savedPreparation(validateState(catalog,state).mealPlanning,planningAt).hours,0);
  assert.deepEqual(state.inventory,{milk:1});
});
test('positive manual preparation stays on the current meal until the target crosses a meal boundary',()=>{
  const state=setup(),planningAt=new Date(2026,10,30,11),recipeId='WARM_MOOMOO_MILK';
  state.inventory={milk:1};
  state.inventoryRecordedAt=new Date(2026,10,30,8).toISOString();
  state.settings.skillBonus=7;
  for(const [hours,hour,minute,laterMeal] of [[0,11,0,false],[3.5,11,30,false],[4,12,0,true]]){
    const target=new Date(2026,10,30,hour,minute);
    const timing=preparationTiming(state,{hours},planningAt);
    assert.equal(timing.laterMeal,laterMeal);
    assert.equal(timing.at.toISOString(),target.toISOString());
    assert.equal(timing.hours,hours);
    const options={recipeId,...planningPreparation(catalog,state,{hours},planningAt)};
    const result=selectSingleMeal(catalog,state,options,planningAt);
    assert.equal(result.ok,hours>0);
    assert.equal(result.capacity.total,22);
    const saved=saveSingleMeal(catalog,state,result,options,planningAt,'test');
    assert.equal(saved.slot,mealWindow(target).key);
    assert.equal(preparationTiming(state,savedPreparation(saved,planningAt),planningAt).laterMeal,laterMeal);
  }
});
test('a completed meal advances the forecast to the next scheduled uncooked meal',()=>{
  const state=setup(),planningAt=new Date(2026,10,30,11),next=new Date(2026,10,30,13);
  state.completedMeal=mealWindow(planningAt).key;
  state.inventoryRecordedAt=new Date(2026,10,30,10,30).toISOString();
  state.inventory={milk:8};
  state.settings.mealHours=[8,13,18];
  const timing=preparationTiming(state,{},planningAt);
  assert.equal(timing.currentMealDone,true);
  assert.equal(timing.laterMeal,true);
  assert.equal(timing.hours,2.5);
  assert.equal(timing.at.toISOString(),next.toISOString());
  const recipeId='WARM_MOOMOO_MILK',options={recipeId,...planningPreparation(catalog,state,{hours:0},planningAt)};
  const saved=saveSingleMeal(catalog,state,selectSingleMeal(catalog,state,options,planningAt),options,planningAt,'next');
  assert.equal(saved.slot,mealWindow(next).key);
  assert.equal(saved.forecastAt,next.toISOString());
  assert.equal(saved.hours,0);
  assert.deepEqual(savedPreparation(saved,planningAt),{hours:0,forecastAt:next.toISOString()});
});
test('legacy cooking receipts give an estimate only until a recorded bag time is available',()=>{
  const state=setup(),planningAt=new Date(2026,10,30,11);
  assert.equal(preparationTiming(state,{},planningAt).hours,0);
  state.meals=[{time:new Date(2026,10,30,8).toISOString()},null,{time:'bad'},{time:new Date(2026,10,29,18).toISOString()}];
  assert.equal(inventoryTime(state),new Date(2026,10,30,8).getTime());
  assert.equal(preparationTiming(state,{},planningAt).hours,3);
  state.inventoryRecordedAt=new Date(2026,10,30,10,30).toISOString();
  assert.equal(preparationTiming(state,{},planningAt).hours,.5);
  state.inventoryRecordedAt=new Date(2026,9,30).toISOString();
  assert.equal(preparationTiming(state,{},planningAt).hours,168);
  state.inventoryRecordedAt=new Date(2026,10,30,12).toISOString();
  assert.equal(preparationTiming(state,{},planningAt).hours,0);
  assert.throws(()=>validateState(catalog,{...state,inventoryRecordedAt:'bad'}),/背包记录时间/);
});
test('fractional preparation hours survive validation and a predicted plan cannot consume actual stock',async()=>{
  const lunch=new Date(2026,10,30,12),state=setup(),options={recipeId:'WARM_MOOMOO_MILK',hours:4.5,forecastAt:lunch.toISOString()};
  const selected=selectSingleMeal(catalog,state,options,now());assert.ok(selected.ok);
  state.mealPlanning=saveSingleMeal(catalog,state,selected,options,now(),'future');
  assert.equal(validateState(catalog,state).mealPlanning.hours,4.5);
  const memory=new MemoryStorage();memory.setItem('test',JSON.stringify(state));const store=new Store(catalog,memory,'test');
  const preview=materializeSingleMeal(catalog,state,state.mealPlanning,now());assert.ok(preview.ok);assert.equal(preview.projected,true);assert.equal(needsNewMeal(state,now()),false);
  await assert.rejects(()=>store.confirmMeal(0,preview,now()),/预测/);assert.deepEqual(store.load().inventory,{});
  const imported=await store.applyInventory(0,Object.entries(preview.used).map(([id,quantity])=>({id,quantity})),'collected',{now:now()});
  assert.equal(imported.mealPlanning.id,'future');const actual=materializeSingleMeal(catalog,imported,imported.mealPlanning,now());assert.ok(actual.ok);assert.equal(Boolean(actual.projected),false);
  await assert.rejects(()=>store.confirmMeal(imported.revision,actual,now()),/未到该餐次/);
  assert.deepEqual(store.load().inventory,imported.inventory);
  const cooked=await store.confirmMeal(imported.revision,actual,lunch);assert.equal(cooked.mealPlanning.status,'cooked');assert.equal(cooked.meals.length,1);
  assert.equal(cooked.inventoryRecordedAt,lunch.toISOString());
  assert.equal(cooked.meals[0].time,cooked.inventoryRecordedAt);
});
test('updating a bag rebases the remaining preparation instead of adding the same time twice',()=>{
  const state=setup(),options={hours:4.5,forecastAt:new Date(2026,10,30,12).toISOString()};
  state.mealPlanning=saveSingleMeal(catalog,state,selectSingleMeal(catalog,state,options,now()),options,now(),'future');
  rebasePreparation(state,new Date(2026,10,30,10));assert.equal(state.mealPlanning.hours,2);
  rebasePreparation(state,new Date(2026,10,30,13));assert.equal(state.mealPlanning.hours,0);
});
test('confirming unchanged bag counts resets the estimate without moving the saved meal',async()=>{
  const state=setup(),recorded=new Date(2026,10,30,8),planningAt=new Date(2026,10,30,11);
  state.inventory={milk:1};state.inventoryRecordedAt=recorded.toISOString();
  const forecastAt=new Date(2026,10,30,12).toISOString();
  const options={recipeId:'WARM_MOOMOO_MILK',...planningPreparation(catalog,state,{forecastAt},planningAt)};
  const result=selectSingleMeal(catalog,state,options,planningAt);
  assert.ok(result.ok);
  state.mealPlanning=saveSingleMeal(catalog,state,result,options,planningAt,'upcoming');
  const storage=new MemoryStorage();storage.setItem('test',JSON.stringify(state));const store=new Store(catalog,storage,'test');
  const reviewedAt=new Date(2026,10,30,11,30),items=[{id:'milk',quantity:1}];
  const updated=await store.applyInventory(0,items,'confirm-same',{now:reviewedAt});
  assert.deepEqual(updated.inventory,state.inventory);
  assert.equal(store.load().inventoryRecordedAt,reviewedAt.toISOString());
  assert.equal(updated.mealPlanning.forecastAt,forecastAt);
  assert.equal(updated.mealPlanning.hours,.5);
  assert.equal(materializeSingleMeal(catalog,updated).ok,false);
  assert.deepEqual(await store.applyInventory(updated.revision,items,'confirm-same',{now:new Date(2026,10,30,11,45)}),updated);
});
test('a triggered expansion survives skipping Sunday dinner but a planned dinner consumes it',()=>{
  const state=setup();state.settings.actualPot=100;state.settings.skillBonus=27;state.settings.sunday=true;
  state.inventory={milk:230};
  const sunday=new Date(2026,10,29,22),next=nextMealPreparation(sunday);
  const options={forecastAt:next.at,recipeId:'WARM_MOOMOO_MILK'};
  const suggested={recipeId:options.recipeId,suggested:true};
  replaceSingleMeal(catalog,state,selectSingleMeal(catalog,state,suggested,sunday),suggested,sunday);
  assert.equal(validateState(catalog,state).mealPlanning.suggested,true);
  const skipped=selectSingleMeal(catalog,state,options,sunday);
  assert.equal(skipped.capacity.total,42);
  assert.equal(skipped.remaining.milk,188);
  const dinner={recipeId:options.recipeId};
  replaceSingleMeal(catalog,state,selectSingleMeal(catalog,state,dinner,sunday),dinner,sunday);
  const future=preparationState(catalog,state,options,sunday);
  assert.equal(future.settings.actualPot,null);assert.equal(future.settings.skillBonus,0);assert.equal(future.settings.sunday,false);
  assert.equal(state.settings.actualPot,100);assert.equal(state.settings.skillBonus,27);
});
test('the Sunday pot follows the target meal at both 04:00 boundaries',()=>{
  const state=setup(),recipeId='WARM_MOOMOO_MILK';
  state.settings.basePot=51;state.inventory={milk:250};
  const earlySunday=new Date(2026,11,6,3,59),sunday=new Date(2026,11,6,4);
  const earlyMonday=new Date(2026,11,7,3,59),monday=new Date(2026,11,7,4);
  for(const [at,capacity] of [[earlySunday,51],[sunday,102],[earlyMonday,102],[monday,51]]){
    state.settings.sunday=capacity===51; // Old archive with the opposite manual setting.
    const result=selectSingleMeal(catalog,state,{recipeId},at);
    assert.equal(result.capacity.total,capacity);
    assert.equal(result.usedQuantity,capacity);
  }
  state.settings.actualPot=80;state.settings.skillBonus=7;
  assert.equal(selectSingleMeal(catalog,state,{recipeId},earlyMonday).capacity.total,80);
  assert.equal(selectSingleMeal(catalog,state,{recipeId,forecastAt:sunday.toISOString()},earlySunday).capacity.total,109);
});
test('dinner deducts saved lunch use from the post-breakfast bag and reconciles with a fresh bag',async()=>{
  const state=setup(),breakfast=new Date(2026,11,7,8),lunch=new Date(2026,11,7,12),dinner=new Date(2026,11,7,18);
  state.inventory={milk:40};
  const options={recipeId:'WARM_MOOMOO_MILK'};
  replaceSingleMeal(catalog,state,selectSingleMeal(catalog,state,options,breakfast),options,breakfast);
  const storage=new MemoryStorage();storage.setItem('test',JSON.stringify(state));const store=new Store(catalog,storage,'test');
  const cooked=await store.confirmMeal(0,materializeSingleMeal(catalog,state,state.mealPlanning,breakfast),breakfast);
  assert.equal(cooked.inventory.milk,25);

  const planAt=async(at,revision)=>store.mutate(revision,s=>{
    const request={...options,forecastAt:at.toISOString()};
    replaceSingleMeal(catalog,s,selectSingleMeal(catalog,s,request,breakfast),request,breakfast);
  });
  const lunchState=await planAt(lunch,cooked.revision);
  assert.deepEqual(lunchState.mealPlanning.used,{milk:15});
  const forecast=currentForecast(catalog,lunchState),forecastHours=(dinner-breakfast)/3600000;
  const gross=projectedInventory(lunchState.inventory,forecast,forecastHours).inventory;
  const net=preparationState(catalog,lunchState,{hours:forecastHours,forecastAt:dinner.toISOString()},breakfast,forecast).inventory;
  assert.equal(net.milk,gross.milk-15);
  const dinnerState=await planAt(dinner,lunchState.revision);
  const saved=store.load(),preview=materializeSingleMeal(catalog,saved,saved.mealPlanning,breakfast);
  assert.deepEqual(saved.plannedMealUses,[{slot:mealWindow(lunch).key,at:lunch.toISOString(),used:{milk:15},currentPlanId:null}]);
  assert.deepEqual(preview.used,{milk:10});
  assert.equal(preview.remaining.milk,0);
  assert.equal(preview.hasEarlierMealUses,true);
  assert.equal(saved.inventory.milk,25);
  await assert.rejects(()=>store.confirmMeal(dinnerState.revision,preview,dinner),/预测/);
  const recordedLunch={...saved,inventory:{milk:10},completedMeal:mealWindow(lunch).key,inventoryRecordedAt:lunch.toISOString()};
  const afterLunch=materializeSingleMeal(catalog,recordedLunch,recordedLunch.mealPlanning,dinner);
  assert.equal(afterLunch.ok,true);
  assert.equal(Boolean(afterLunch.projected),false);

  const updated=await store.applyInventory(dinnerState.revision,[{id:'milk',quantity:16}],'dinner-bag',{now:dinner});
  const actual=materializeSingleMeal(catalog,updated,updated.mealPlanning,dinner);
  assert.equal(actual.ok,true);
  assert.equal(Boolean(actual.projected),false);
  assert.equal(actual.remaining.milk,6);
  const confirmed=await store.confirmMeal(updated.revision,actual,dinner);
  assert.deepEqual(confirmed.inventory,{milk:6});
});
test('replanning lunch holds breakfast once and releases the serving used by breakfast',()=>{
  const state=setup(),breakfast=new Date(2026,11,7,8),lunch=new Date(2026,11,7,12);
  state.inventory={milk:50};
  state.plans=[{id:'milk-reserve',recipeId:'WARM_MOOMOO_MILK',servings:1}];
  const chosen={recipeId:'WARM_MOOMOO_MILK',currentPlanId:'milk-reserve'};
  replaceSingleMeal(catalog,state,selectSingleMeal(catalog,state,chosen,breakfast),chosen,breakfast);
  const options={recipeId:chosen.recipeId,forecastAt:lunch.toISOString()};
  for(let attempt=0;attempt<2;attempt++){
    const result=selectSingleMeal(catalog,state,options,breakfast);
    assert.equal(result.remaining.milk,20);
    assert.equal(result.reserve.enabled,false);
    replaceSingleMeal(catalog,state,result,options,breakfast);
    assert.equal(state.plannedMealUses.length,1);
    assert.equal(state.plans[0].servings,1);
  }
});
test('a saved next meal displays the planned pot capacity even when the bag already covers its use',()=>{
  const state=setup(),planningAt=new Date(2026,10,30,11),lunch=new Date(2026,10,30,12);
  state.inventory={milk:99};state.settings.skillBonus=7;
  const options={recipeId:'WARM_MOOMOO_MILK',hours:0,forecastAt:lunch.toISOString()};
  const result=selectSingleMeal(catalog,state,options,planningAt);
  state.mealPlanning=saveSingleMeal(catalog,state,result,options,planningAt,'lunch');
  const displayed=materializeSingleMeal(catalog,state,state.mealPlanning,planningAt);
  assert.equal(displayed.ok,true);
  assert.equal(displayed.capacity.total,result.capacity.total);
  assert.equal(displayed.capacity.total,22);
  assert.deepEqual(displayed.used,result.used);
});
test('invalid preparation duration or forecast timestamps cannot enter an archive',()=>{
  const state=setup(),options={hours:4.5},result=selectSingleMeal(catalog,state,options,now());state.mealPlanning=saveSingleMeal(catalog,state,result,options,now(),'future');
  for(const patch of [{hours:-1},{hours:NaN},{hours:169},{forecastAt:'bad'},{forecastAt:new Date(2026,10,29).toISOString()}])
    assert.throws(()=>validateState(catalog,{...state,mealPlanning:{...state.mealPlanning,...patch}}));
});
