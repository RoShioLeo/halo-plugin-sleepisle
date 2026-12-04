import {SHARE_LIMITS,SHARE_KINDS,validShareId,validateCaptureFiles} from './share-import.js';
const NAME='sleepisle-share-inbox-v1',STORE='batches';
function open(){return new Promise((resolve,reject)=>{
  const request=indexedDB.open(NAME,1);
  request.onupgradeneeded=()=>request.result.createObjectStore(STORE,{keyPath:'id'});
  request.onerror=()=>reject(request.error);
  request.onsuccess=()=>{const db=request.result;db.onversionchange=()=>db.close();resolve(db);};
});}
// A single transaction bounds the inbox even when two shares arrive together.
async function update(work){
  const db=await open();
  try{return await new Promise((resolve,reject)=>{
    const tx=db.transaction(STORE,'readwrite'),store=tx.objectStore(STORE),request=store.getAll();let result;
    tx.oncomplete=()=>resolve(result);tx.onabort=tx.onerror=()=>reject(tx.error||new Error('分享图片暂存失败'));
    request.onsuccess=()=>{
      try{
        const now=Date.now(),live=[];
        for(const row of request.result){if(!Number.isFinite(row.createdAt)||row.createdAt>now+60000||now-row.createdAt>=SHARE_LIMITS.ttl)store.delete(row.id);else live.push(row);}
        result=work(store,live,now);
      }catch(error){tx.abort();reject(error);}
    };
  });}finally{db.close();}
}
export function saveSharedBatch(files){
  validateCaptureFiles(files,SHARE_LIMITS);
  return update((store,rows,now)=>{
    const sorted=rows.sort((a,b)=>a.createdAt-b.createdAt);
    while(sorted.length>=SHARE_LIMITS.batches)store.delete(sorted.shift().id);
    const id=crypto.randomUUID();store.put({id,createdAt:now,kind:'auto',files});return id;
  });
}
export function readSharedBatch(id){
  if(!validShareId(id))return Promise.resolve(null);
  return update((store,rows)=>rows.find(row=>row.id===id)||null);
}
export function changeSharedKind(id,kind){
  if(!validShareId(id)||!SHARE_KINDS.includes(kind))return Promise.resolve();
  return update((store,rows)=>{const row=rows.find(x=>x.id===id);if(row)store.put({...row,kind});});
}
export function dropSharedBatch(id){return validShareId(id)?update(store=>store.delete(id)):Promise.resolve();}
export function pruneSharedBatches(){return update(()=>{});}
