// Routes are local to the tool. Never expose account data or a box ID in a URL.
const routes=new Set(['training','food','team','box','islands','box/new','box/profile','box/import']);
export function workspaceRoute(hash){
  const path=hash.replace(/^#\/?/,'');
  return routes.has(path)?path:'box';
}

export function createNavigation(host,onRestore){
  const {history,location}=host;
  const current=()=>workspaceRoute(location.hash);
  const visit=(path,{replace=false,partnerId=null}={})=>{
    if(!routes.has(path))throw new Error('未知工具页面');
    if(path===current())return;
    const entry={from:replace?history.state?.from:current(),partnerId};
    history[replace?'replaceState':'pushState'](entry,'','#/'+path);
  };
  const leave=(fallback)=>{
    if(history.state?.from&&routes.has(history.state.from))history.back();
    else{visit(fallback,{replace:true});onRestore(fallback);}
  };
  host.addEventListener('popstate',()=>onRestore(current()));
  const selected=()=>history.state?.partnerId||null;
  const select=partnerId=>history.replaceState({...history.state,partnerId},'',location.href);
  return {current,visit,leave,selected,select};
}
