import test from 'node:test';
import assert from 'node:assert/strict';
import { catalog,example } from './helpers.mjs';
import { AccountStore,AccountTransport } from '../web/core/account.js';
import {mealSchedule,mealWindow} from '../web/core/meal-planner.js';

class Server {
  records=new Map();active='alice';
  transport(){return {read:async()=>this.read(),write:async(accountId,revision,state)=>{
    if(accountId!==this.active)throw new Error('登录账号已变化');
    const before=this.read();if(before.revision!==revision)throw new Error('其他设备更新，请刷新');
    const next=structuredClone(state);next.revision=revision+1;this.records.set(this.active,next);return this.read();
  }};}
  read(){const state=this.records.get(this.active)||null;return structuredClone({accountId:this.active,accountName:this.active,revision:state?.revision||0,state});}
}
test('account documents survive reload and remain isolated across users',async()=>{
  const server=new Server(),alice=new AccountStore(catalog,server.transport(),server.read());
  await alice.saveProfile(0,example);await alice.applyInventory(1,[{id:'tail',quantity:4}]);
  const secondDevice=new AccountStore(catalog,server.transport(),server.read());assert.equal(secondDevice.load().profiles.length,1);assert.equal(secondDevice.load().inventory.tail,4);
  server.active='bob';const bob=new AccountStore(catalog,server.transport(),server.read());assert.equal(bob.load().profiles.length,0);await bob.applyInventory(0,[{id:'tail',quantity:99}]);
  server.active='alice';await secondDevice.refresh();assert.equal(secondDevice.load().inventory.tail,4);
});
test('optimistic conflict preserves unsaved local cache and requires explicit refresh',async()=>{
  const server=new Server(),first=new AccountStore(catalog,server.transport(),server.read()),second=new AccountStore(catalog,server.transport(),server.read());
  await first.applyInventory(0,[{id:'milk',quantity:30}]);
  await assert.rejects(()=>second.applyInventory(0,[{id:'milk',quantity:25}]),/刷新/);
  assert.deepEqual(second.load().inventory,{});await second.refresh();assert.equal(second.load().inventory.milk,30);
  await second.applyInventory(1,[{id:'milk',quantity:25}]);assert.equal(server.read().state.inventory.milk,25);
});
test('changing login identity cannot save the prior account document into a new account',async()=>{
  const server=new Server(),store=new AccountStore(catalog,server.transport(),server.read());server.active='bob';
  await assert.rejects(()=>store.saveProfile(0,example),/账号已变化/);await assert.rejects(()=>store.refresh(),/账号已变化/);
  assert.equal(server.records.size,0);assert.equal(store.load().profiles.length,0);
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
