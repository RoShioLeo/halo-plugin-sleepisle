import test from 'node:test';
import assert from 'node:assert/strict';
import {workspaceRoute,createNavigation} from '../web/core/navigation.js';

function browser(hash=''){
  const host=new EventTarget(),entries=[{hash,state:null}];
  let index=0;
  host.location={hash};
  host.history={
    get state(){return entries[index].state;},
    replaceState(state,_,hash){entries[index]={hash,state};host.location.hash=hash;},
    pushState(state,_,hash){index++;this.replaceState(state,_,hash);},
    back(){
      if(index===0)return;
      host.location.hash=entries[--index].hash;
      host.dispatchEvent(new Event('popstate'));
    }
  };
  return host;
}

test('only supported paths resolve to tools or the import dialog',()=>{
  for(const path of ['training','food','team','box','box/import','box/new','box/profile','islands']){
    assert.equal(workspaceRoute('#/'+path),path);
  }
  for(const path of ['','#content','#/judge','#/training/invalid','#/constructor'])assert.equal(workspaceRoute(path),'box');
});

test('island management returns to the previous tool, including after repeated clicks',()=>{
  const restored=[],router=createNavigation(browser(),route=>restored.push(route));
  router.visit('team');router.visit('islands');router.visit('islands');router.leave('box');
  assert.deepEqual(restored,['team']);
  assert.equal(router.current(),'team');
});

test('closing import restores the box on both normal entry and a direct link',()=>{
  for(const hash of ['#/box','#/box/import']){
    const restored=[],router=createNavigation(browser(hash),route=>restored.push(route));
    router.visit('box/import');router.leave('box');
    assert.deepEqual(restored,['box']);
    assert.equal(router.current(),'box');
  }
});
