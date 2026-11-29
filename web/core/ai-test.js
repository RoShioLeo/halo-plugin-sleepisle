export async function testAiConnection(kind,values={},fetchImpl=globalThis.fetch.bind(globalThis)){
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),35000);
  const options={credentials:'same-origin',cache:'no-store',signal:controller.signal};
  try{
    const csrfResponse=await fetchImpl('/tools/sleepisle/api/csrf',options),csrf=await csrfResponse.json();
    if(!csrfResponse.ok)throw new Error('登录状态失效，请刷新后台');
    const settings={};
    for(const key of kind==='vision'?['baseUrl','model','apiKey','jsonMode']:['model'])if(typeof values[key]===(key==='jsonMode'?'boolean':'string'))settings[key]=values[key];
    const headers={'Content-Type':'application/json'};if(csrf.token)headers[csrf.headerName]=csrf.token;
    const response=await fetchImpl('/tools/sleepisle/api/ai/test',{...options,method:'POST',headers,body:JSON.stringify({kind,settings})});
    const result=await response.json();if(!response.ok)throw new Error(result.message||'AI 测试失败，请检查模型配置');
    if(result.success!==true||typeof result.model!=='string'||typeof result.message!=='string'||!Number.isFinite(result.elapsedMs))throw new Error('测试服务返回格式不正确');
    return result;
  }catch(error){if(error?.name==='AbortError')throw new Error('测试超时，请检查服务地址和网络');throw error;}
  finally{clearTimeout(timer);}
}
