import { Store,validateState,initialState,invalidateMealPlanning,revisionConflict } from './storage.js';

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
    super(catalog,null);this.transport=transport;this.key=null;this.accountId=view.accountId;this.accountName=view.accountName;this.hydrate(view);
  }
  hydrate(view){
    if(view.accountId!==this.accountId)throw new Error('登录账号已变化，请重新载入页面');
    const value=view.state?validateState(this.catalog,view.state):initialState();
    value.meals=Array.isArray(view.state?.meals)?view.state.meals.slice(-20):[];
    if(view.state&&value.revision!==view.revision)throw new Error('账号存档版本不一致，请重新载入');
    value.revision=view.revision;this.value=value;this.exists=Boolean(view.state);
  }
  load(){return structuredClone(this.value);}
  async refresh(){this.hydrate(await this.transport.read());return this.load();}
  async mutate(expected,action){
    if(expected!==this.value.revision)throw revisionConflict();
    const next=this.load();if(action(next)===false)return this.load();
    invalidateMealPlanning(this.value,next);
    const checked=validateState(this.catalog,next);checked.meals=next.meals.slice(-20);
    // Only commit the local cache after the private server document was saved successfully.
    const view=await this.transport.write(this.accountId,expected,checked);this.hydrate(view);return this.load();
  }
}
