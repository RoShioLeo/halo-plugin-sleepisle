const MiB=1024*1024;
export const CAPTURE_LIMITS=Object.freeze({images:6,singleBytes:5*MiB,totalBytes:10*MiB});
export const SHARE_LIMITS=Object.freeze({...CAPTURE_LIMITS,images:30,totalBytes:50*MiB,ttl:20*60*1000,batches:3});
export const SHARE_KINDS=['auto','pokemon','pokemon-batch','inventory','recipes'];
export const validShareId=id=>typeof id==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(id);
export function validateCaptureFiles(files,limits=CAPTURE_LIMITS){
  if(!files.length||files.length>limits.images||files.some(f=>!f||!Number.isFinite(f.size)||f.size<=0||f.size>limits.singleBytes)||files.reduce((sum,f)=>sum+f.size,0)>limits.totalBytes)
    throw new Error(`支持最多 ${limits.images} 张 PNG / JPEG，单张 ${limits.singleBytes/MiB} MiB，合计 ${limits.totalBytes/MiB} MiB`);
}
export async function sharedImages(files){
  validateCaptureFiles(files,SHARE_LIMITS);
  return Promise.all(files.map(async(file,index)=>{
    if(typeof file.slice!=='function')throw new Error('请选择 PNG / JPEG 图片');
    const head=new Uint8Array(await file.slice(0,8).arrayBuffer());
    const png=head.length===8&&[137,80,78,71,13,10,26,10].every((n,i)=>head[i]===n);
    const jpeg=head.length>=3&&head[0]===255&&head[1]===216&&head[2]===255;
    if(!png&&!jpeg)throw new Error('分享内容不是 PNG / JPEG 图片');
    const type=png?'image/png':'image/jpeg',name=String(file.name||'截图-'+(index+1)+(png?'.png':'.jpg')).replace(/[\\/\x00-\x1f]/g,'').slice(-160);
    return new File([file],name,{type,lastModified:file.lastModified||Date.now()});
  }));
}
export function isShareRequest(request,scope){
  const url=new URL(request.url),target=new URL('share-target',scope);
  return request.method==='POST'&&url.origin===target.origin&&url.pathname===target.pathname;
}
export async function receiveShare(request,scope,save){
  const redirect=new URL(scope);
  try{
    const length=Number(request.headers.get('content-length'));
    if(length>SHARE_LIMITS.totalBytes+SHARE_LIMITS.images*4096)throw new Error('too-large');
    const form=await request.formData(),files=await sharedImages(form.getAll('images'));
    const id=await save(files);if(!validShareId(id))throw new Error('save-failed');
    redirect.searchParams.set('share',id);
  }catch(error){
    const message=String(error?.message||'');
    redirect.searchParams.set('share_error',message==='too-large'?'size':error?.name==='QuotaExceededError'?'storage':message.includes('图片')||message.includes('PNG')?'images':'receive');
  }
  return new Response(null,{status:303,headers:{Location:redirect.href,'Cache-Control':'no-store'}});
}
