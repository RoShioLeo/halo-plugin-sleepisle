const failure='公告同步失败，请重试';

export class CalendarAdminTransport {
  constructor(fetchImpl=globalThis.fetch){this.fetch=fetchImpl.bind(globalThis);}
  async request(path,options={}){
    const failure=options.method==='PUT'?'活动修正保存失败，请重试':'活动读取失败，请重试';
    const response=await this.fetch(path,{credentials:'same-origin',cache:'no-store',...options}).catch(()=>{throw new Error(failure);});
    const body=await response.json().catch(()=>null);
    if(!response.ok)throw new Error(body?.message||failure);
    if(body?.schemaVersion!==1||!Number.isSafeInteger(body.revision)||!Array.isArray(body.events))throw new Error('活动资料格式有误，请刷新');
    return body;
  }
  read(){return this.request('api/calendar/manage');}
  async save(id,body){
    const response=await this.fetch('api/csrf',{credentials:'same-origin',cache:'no-store'}),csrf=await response.json();
    if(!response.ok)throw new Error('登录状态已失效，请刷新');
    const headers={'Content-Type':'application/json'};if(csrf.token)headers[csrf.headerName]=csrf.token;
    return this.request('api/calendar/manage/'+encodeURIComponent(id),{method:'PUT',headers,body:JSON.stringify(body)});
  }
}

// Manual refresh uses the existing administrator-only, CSRF-protected endpoint.
// A cached response can arrive before the source fetch ends, so follow that task.
export async function refreshOfficialCalendar({fetchImpl=globalThis.fetch,onUpdate=()=>{},pause=ms=>new Promise(resolve=>setTimeout(resolve,ms)),maxPolls=15}={}){
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),45000);
  const request=async(path,options={})=>{
    const response=await fetchImpl(path,{credentials:'same-origin',cache:'no-store',signal:controller.signal,...options});
    const data=await response.json();
    if(!response.ok)throw new Error(data.message||failure);
    return data;
  };
  const publish=data=>{
    if(data?.schemaVersion!==1||!Array.isArray(data.events))throw new Error(failure);
    onUpdate(data);return data;
  };
  try{
    const csrf=await request('api/csrf'),headers={};
    if(csrf.token)headers[csrf.headerName]=csrf.token;
    let data=publish(await request('api/calendar/refresh',{method:'POST',headers}));
    for(let i=0;i<maxPolls&&data.status==='refreshing';i++){
      await pause(2000);
      if(controller.signal.aborted)throw new Error(failure);
      data=publish(await request('api/calendar'));
    }
    return data;
  }finally{clearTimeout(timer);}
}
