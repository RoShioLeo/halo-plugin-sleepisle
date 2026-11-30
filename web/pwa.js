import {pruneSharedBatches} from './core/share-inbox.js';
if(location.pathname==='/tools/sleepisle')history.replaceState(history.state,'','/tools/sleepisle/'+location.search+location.hash);
let installPrompt=null,ready=false;
const android=/Android/i.test(navigator.userAgent),standalone=()=>matchMedia('(display-mode: standalone)').matches;
const control=()=>document.getElementById('installApp');
const refresh=()=>{if(control())control().hidden=!(android&&ready&&installPrompt&&!standalone());};
window.addEventListener('beforeinstallprompt',event=>{if(!android)return;event.preventDefault();installPrompt=event;refresh();});
window.addEventListener('appinstalled',()=>{installPrompt=null;refresh();});
export const shareWorkerReady=window.isSecureContext&&'serviceWorker' in navigator?
  navigator.serviceWorker.register('/tools/sleepisle/share-worker.js',{type:'module',scope:'/tools/sleepisle/',updateViaCache:'none'})
    .then(()=>navigator.serviceWorker.ready).then(registration=>{ready=true;refresh();return registration;}).catch(()=>null):Promise.resolve(null);
export function setupInstall(onError){
  control().onclick=async()=>{
    const prompt=installPrompt;if(!prompt)return;
    installPrompt=null;refresh();
    try{await prompt.prompt();await prompt.userChoice;}catch{onError('未能安装，请使用 Chrome 菜单中的“安装应用”');}
  };
  refresh();pruneSharedBatches().catch(()=>{});
}
