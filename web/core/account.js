import { Store,validateState,initialState,invalidateMealPlanning } from './storage.js';

async function json(response) {
  let value;try{value=await response.json();}catch{throw new Error('账号存档服务未返回有效资料，请保留当前页面并稍后重试');}
  if(!response.ok)throw Object.assign(new Error(value.message||([401,403].includes(response.status)?'登录已失效，请登录后重新载入页面':'账号存档读写失败，请稍后重试')),{status:response.status});
  return value;
}
export class AccountTransport {
  constructor(fetcher=globalThis.fetch.bind(globalThis)){this.fetch=fetcher;}
  async read(){return json(await this.fetch('api/archive',{credentials:'same-origin',cache:'no-store'}));}
  async write(accountId,expectedRevision,state){
    const csrf=await json(await this.fetch('api/csrf',{credentials:'same-origin',cache:'no-store'}));
    const headers={'Content-Type':'application/json'};if(csrf.token)headers[csrf.headerName]=csrf.token;
    return json(await this.fetch('api/archive',{method:'PUT',credentials:'same-origin',headers,body:JSON.stringify({accountId,expectedRevision,state})}));
  }
}
export class AccountStore extends Store {
  constructor(catalog,transport,view){
    super(catalog,null);this.transport=transport;this.key=null;this.accountId=view.accountId;this.accountName=view.accountName;this.pending=Promise.resolve();this.hydrate(view);
  }
  hydrate(view){
    if(view.accountId!==this.accountId)throw Object.assign(new Error('登录账号已变化，请重新载入页面'),{code:'account-changed'});
    const value=view.state?validateState(this.catalog,view.state):initialState();
    value.meals=Array.isArray(view.state?.meals)?view.state.meals.slice(-20):[];
    if(view.state&&value.revision!==view.revision)throw new Error('账号存档版本不一致，请重新载入');
    value.revision=view.revision;this.value=value;this.exists=Boolean(view.state);
  }
  load(){return structuredClone(this.value);}
  enqueue(work){
    const result=this.pending.then(work);this.pending=result.catch(()=>{});return result;
  }
  async readLatest(){this.hydrate(await this.transport.read());return this.load();}
  refresh(){return this.enqueue(()=>this.readLatest());}
  mutate(expected,action){
    return this.enqueue(async()=>{
      for(let attempt=0;attempt<4;attempt++){
        const before=this.load(),next=structuredClone(before);
        if(action(next)===false)return before;
        invalidateMealPlanning(before,next,this.catalog);
        const checked=validateState(this.catalog,next);checked.meals=next.meals.slice(-20);
        try{
          // Every retry reruns the operation against current data, including cooking guards.
          const view=await this.transport.write(this.accountId,before.revision,checked);this.hydrate(view);return this.load();
        }catch(error){
          if(error.status!==409)throw error;
          await this.readLatest();
          if(attempt===3)throw Object.assign(new Error('最新资料已同步，保存暂未完成，请再试一次'),{code:'archive-busy'});
        }
      }
    });
  }
}
