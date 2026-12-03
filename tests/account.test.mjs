import test from 'node:test';
import assert from 'node:assert/strict';
import { catalog,example,profile } from './helpers.mjs';
import { AccountStore,AccountTransport } from '../web/core/account.js';
import {mealSchedule,mealWindow} from '../web/core/meal-planner.js';
import {selectSingleMeal,saveSingleMeal,materializeSingleMeal} from '../web/core/single-meal.js';
import {bagSnapshot} from '../web/core/recognition.js';

class Server {
  records=new Map();active='alice';
  transport(){return {read:async()=>this.read(),write:async(accountId,revision,state)=>{
    if(accountId!==this.active)throw Object.assign(new Error('登录账号已变化'),{status:409});
    const before=this.read();if(before.revision!==revision)throw Object.assign(new Error('其他设备更新，请刷新'),{status:409});
    const next=structuredClone(state);next.revision=revision+1;this.records.set(this.active,next);return this.read();
  }};}
  read(){const state=this.records.get(this.active)||null;return structuredClone({accountId:this.active,accountName:this.active,revision:state?.revision||0,state});}
}
test('automatic planning and GO Plus settings survive retries without replacing another device manual selection',async()=>{
  const server=new Server(),first=new AccountStore(catalog,server.transport(),server.read());
  await first.mutate(0,s=>{s.inventory={apple:40,milk:30,sausage:20};const options={recipeId:'auto'};s.mealPlanning=saveSingleMeal(catalog,s,selectSingleMeal(catalog,s,options),options);});
  const second=new AccountStore(catalog,server.transport(),server.read());
  await first.mutate(first.load().revision,s=>{s.settings.goPlusEnabled=true;s.settings.goPlusLevel=20;});
  const merged=await second.applyInventory(second.load().revision,[{id:'apple',quantity:90}]);
  assert.equal(merged.settings.goPlusLevel,20);assert.equal(merged.settings.goPlusEnabled,true);assert.equal(merged.mealPlanning.selectionMode,'auto');
  assert.deepEqual(merged.mealPlanning.used,selectSingleMeal(catalog,merged,{recipeId:'auto'}).used);
  await first.mutate(first.load().revision,s=>{const options={recipeId:'FANCY_APPLE_CURRY'};s.mealPlanning=saveSingleMeal(catalog,s,selectSingleMeal(catalog,s,options),options);});
  const manual=structuredClone(server.read().state.mealPlanning);
  const latest=await second.mutate(second.load().revision,s=>s.settings.basePot=40);
  assert.deepEqual(latest.mealPlanning,manual);assert.equal(latest.settings.goPlusLevel,20);
});
test('account documents survive reload and remain isolated across users',async()=>{
  const server=new Server(),alice=new AccountStore(catalog,server.transport(),server.read());
  await alice.saveProfile(0,example);await alice.applyInventory(1,[{id:'tail',quantity:4}]);
  const secondDevice=new AccountStore(catalog,server.transport(),server.read());assert.equal(secondDevice.load().profiles.length,1);assert.equal(secondDevice.load().inventory.tail,4);
  server.active='bob';const bob=new AccountStore(catalog,server.transport(),server.read());assert.equal(bob.load().profiles.length,0);await bob.applyInventory(0,[{id:'tail',quantity:99}]);
  server.active='alice';await secondDevice.refresh();assert.equal(secondDevice.load().inventory.tail,4);
});
test('two devices save independent bag counts without asking the second device to refresh',async()=>{
  const server=new Server(),first=new AccountStore(catalog,server.transport(),server.read()),second=new AccountStore(catalog,server.transport(),server.read());
  await first.applyInventory(0,[{id:'milk',quantity:30}]);
  await second.applyInventory(0,[{id:'apple',quantity:25}]);
  assert.deepEqual(second.load().inventory,{milk:30,apple:25});assert.deepEqual(server.read().state.inventory,second.load().inventory);
  await first.applyInventory(1,[{id:'milk',quantity:35}]);assert.deepEqual(server.read().state.inventory,{milk:35,apple:25});
});
test('changing login identity cannot save the prior account document into a new account',async()=>{
  const server=new Server(),store=new AccountStore(catalog,server.transport(),server.read());server.active='bob';
  await assert.rejects(()=>store.saveProfile(0,example),/账号已变化/);await assert.rejects(()=>store.refresh(),/账号已变化/);
  assert.equal(server.records.size,0);assert.equal(store.load().profiles.length,0);
});
test('bag review writes checked zeroes and preserves the latest quantity of unchecked foods',async()=>{
  const server=new Server(),first=new AccountStore(catalog,server.transport(),server.read());
  await first.applyInventory(0,[{id:'milk',quantity:15},{id:'apple',quantity:7},{id:'honey',quantity:11}]);
  const second=new AccountStore(catalog,server.transport(),server.read());
  const {items,keepIds}=bagSnapshot(catalog,[{id:'apple',quantity:21},{id:'milk',quantity:0},{id:'honey',quantity:0,include:false}]);
  await second.applyInventory(1,[{id:'honey',quantity:18}]);
  const updated=await first.applyInventory(1,items,'bag-review',{replace:true,keepIds});
  assert.deepEqual(updated.inventory,{apple:21,milk:0,honey:18});
});
test('failed network write never reports an unpersisted mutation as saved',async()=>{
  const server=new Server(),store=new AccountStore(catalog,{read:async()=>server.read(),write:async()=>{throw new Error('offline');}},server.read());
  await assert.rejects(()=>store.saveProfile(0,example),/offline/);assert.equal(store.load().profiles.length,0);
});
test('account requests send CSRF and current account guard; no credentials or archive owner URL is supplied by callers',async()=>{
  const calls=[],transport=new AccountTransport(async(url,options)=>{
    calls.push({url,options});return {ok:true,json:async()=>url==='api/csrf'?{token:'token-value',headerName:'X-CSRF'}:{accountId:'alice',revision:1,state:null}};
  });
  await transport.write('alice',0,{schemaVersion:1});
  assert.equal(calls.length,2);assert.equal(calls[1].url,'api/archive');assert.equal(calls[1].options.headers['X-CSRF'],'token-value');assert.equal(calls[1].options.credentials,'same-origin');
  assert.deepEqual(JSON.parse(calls[1].options.body),{accountId:'alice',expectedRevision:0,state:{schemaVersion:1}});
});
test('saved planning follows the account across devices and is cleared when another device updates stock',async()=>{
  const server=new Server(),first=new AccountStore(catalog,server.transport(),server.read()),now=new Date(2026,10,29,8);
  await first.mutate(0,s=>s.inventory={apple:30});
  const plan={createdAt:now.toISOString(),recipeId:'auto',currentPlanId:null,avoidOtherRecipes:true,hours:0,times:mealSchedule(now)};
  await first.mutate(1,s=>s.mealPlanning=plan);
  const second=new AccountStore(catalog,server.transport(),server.read());assert.deepEqual(second.load().mealPlanning,plan);
  await second.mutate(2,s=>s.completedMeal=mealWindow(now).key);
  assert.equal(second.load().mealPlanning,null);assert.deepEqual(second.load().inventory,{apple:30});
  await first.refresh();assert.equal(first.load().mealPlanning,null);assert.equal(first.load().completedMeal,mealWindow(now).key);
  server.active='bob';const bob=new AccountStore(catalog,server.transport(),server.read());assert.equal(bob.load().mealPlanning,null);assert.equal(bob.load().completedMeal,null);
});
test('confirmed recipe levels persist to the account without modifying the actual bag',async()=>{
  const server=new Server(),first=new AccountStore(catalog,server.transport(),server.read());
  await first.applyInventory(0,[{id:'milk',quantity:30}]);
  await first.applyRecipeLevels(1,[{id:'WARM_MOOMOO_MILK',level:23}],'screenshot');
  const reloaded=new AccountStore(catalog,server.transport(),server.read());
  assert.equal(reloaded.load().settings.recipeLevels.WARM_MOOMOO_MILK,23);assert.deepEqual(reloaded.load().inventory,{milk:30});
  server.active='bob';const bob=new AccountStore(catalog,server.transport(),server.read());assert.equal(bob.load().settings.recipeLevels.WARM_MOOMOO_MILK,undefined);
});
test('profile saves join current account data and merge independent edits to the same individual',async()=>{
  const server=new Server(),first=new AccountStore(catalog,server.transport(),server.read());
  const original=profile('9',{id:'owned',nickname:'原名'});await first.saveProfile(0,original);
  const second=new AccountStore(catalog,server.transport(),server.read());
  await second.saveProfile(1,{...original,level:41},original);
  await first.saveProfile(1,{...original,nickname:'电脑修改'},original);
  const saved=server.read().state.profiles[0];assert.equal(saved.level,41);assert.equal(saved.nickname,'电脑修改');assert.equal(server.read().state.profiles.length,1);
  const nextA=structuredClone(saved),nextB=structuredClone(saved);
  nextA.subskills[0]='Ingredient Finder S';nextB.subskills[1]='Skill Trigger S';
  await second.saveProfile(2,nextB,saved);await first.saveProfile(3,nextA,saved);
  assert.deepEqual(server.read().state.profiles[0].subskills.slice(0,2),['Ingredient Finder S','Skill Trigger S']);
});
test('a pending profile edit does not recreate an individual removed on another device',async()=>{
  const server=new Server(),first=new AccountStore(catalog,server.transport(),server.read()),original=profile('9',{id:'owned'});
  await first.saveProfile(0,original);const second=new AccountStore(catalog,server.transport(),server.read());await second.mutate(1,s=>s.profiles=[]);
  await assert.rejects(()=>first.saveProfile(1,{...original,nickname:'尚未保存'},original),error=>error.code==='archive-changed');assert.equal(server.read().state.profiles.length,0);assert.equal(first.load().profiles.length,0);
});
test('both devices can confirm the same fixed meal while stock and receipts change only once',async()=>{
  const server=new Server(),first=new AccountStore(catalog,server.transport(),server.read());
  await first.mutate(0,s=>{s.inventory={apple:30};s.settings.basePot=15;s.mealPlanning=saveSingleMeal(catalog,s,selectSingleMeal(catalog,s,{recipeId:'FANCY_APPLE_CURRY'}),{},new Date(),'shared');});
  const second=new AccountStore(catalog,server.transport(),server.read()),meal=materializeSingleMeal(catalog,first.load());
  await Promise.all([first.confirmMeal(1,meal),second.confirmMeal(1,meal)]);
  assert.equal(server.read().state.inventory.apple,30-meal.used.apple);assert.equal(server.read().state.meals.length,1);assert.equal(server.read().revision,2);assert.equal(second.load().mealPlanning.status,'cooked');
});
test('automatic retry revalidates changed plans and never treats a removed fixed plan as a legacy meal',async()=>{
  const server=new Server(),first=new AccountStore(catalog,server.transport(),server.read());
  await first.mutate(0,s=>{s.inventory={apple:30};s.settings.basePot=15;s.mealPlanning=saveSingleMeal(catalog,s,selectSingleMeal(catalog,s,{recipeId:'FANCY_APPLE_CURRY'}),{},new Date(),'shared');});
  const second=new AccountStore(catalog,server.transport(),server.read()),meal=materializeSingleMeal(catalog,first.load());
  await second.mutate(1,s=>s.mealPlanning=null);
  await assert.rejects(()=>first.confirmMeal(1,meal),error=>error.code==='archive-changed');assert.deepEqual(first.load().inventory,{apple:30});assert.equal(first.load().mealPlanning,null);assert.equal(server.read().state.meals.length,0);
});
test('queued refresh cannot replace a newer successful save with an older in-flight read',async()=>{
  const server=new Server(),first=new AccountStore(catalog,server.transport(),server.read());let release;
  const read=first.transport.read;first.transport.read=async()=>{const snapshot=await read();await new Promise(resolve=>release=resolve);return snapshot;};
  const refresh=first.refresh();await new Promise(resolve=>setTimeout(resolve,0));const write=first.applyInventory(0,[{id:'milk',quantity:12}]);
  release();await Promise.all([refresh,write]);assert.equal(first.load().inventory.milk,12);assert.equal(first.load().revision,1);
});
test('authorization and network failures are not retried as version conflicts',async()=>{
  for(const status of [401,403,500]){
    const server=new Server();let writes=0,reads=0;
    const store=new AccountStore(catalog,{read:async()=>{reads++;return server.read();},write:async()=>{writes++;throw Object.assign(new Error('denied'),{status});}},server.read());
    await assert.rejects(()=>store.saveProfile(0,example),/denied/);assert.equal(writes,1);assert.equal(reads,0);assert.equal(store.load().profiles.length,0);
  }
});
