import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {SHARE_LIMITS,validateCaptureFiles,sharedImages,isShareRequest,receiveShare,validShareId} from '../web/core/share-import.js';
const scope='https://example.com/tools/sleepisle/',id='785d5caa-2e22-4d77-8a2a-75cda402ba75';
const png=fs.readFileSync(new URL('../web/img/misc/box.png',import.meta.url));
const file=(bytes=png,type='image/png',name='截图.png')=>new File([bytes],name,{type});
function request(files=[file()],path='share-target'){
  const form=new FormData();for(const f of files)form.append('images',f);
  return new Request(scope+path,{method:'POST',body:form});
}

test('only the exact POST share endpoint is intercepted; account and AI requests remain on the network',()=>{
  assert.equal(isShareRequest(request(),scope),true);
  for(const path of ['api/archive','api/recognize','share-target/','other'])assert.equal(isShareRequest(request([],path),scope),false);
  assert.equal(isShareRequest(new Request(scope+'share-target'),scope),false);
  assert.equal(isShareRequest(new Request('https://other.test/tools/sleepisle/share-target',{method:'POST'}),scope),false);
});

test('image bytes determine the type, including Android images without MIME; files keep names and order',async()=>{
  const normalized=await sharedImages([file(png,'application/octet-stream','a.png'),file(new Uint8Array([255,216,255,224,0,0]),'','b.jpg')]);
  assert.deepEqual(normalized.map(f=>[f.name,f.type]),[['a.png','image/png'],['b.jpg','image/jpeg']]);
  assert.deepEqual(new Uint8Array(await normalized[0].arrayBuffer()),new Uint8Array(png));
  await assert.rejects(()=>sharedImages([file('not an image','image/png')]),/不是/);
});

test('empty, over-count, oversized, excessive total and non-image shares never persist a batch',async()=>{
  let saved=0;const save=()=>{saved++;return id;};
  const tooLarge=file(new Uint8Array(SHARE_LIMITS.singleBytes+1));
  for(const files of [[],Array(SHARE_LIMITS.images+1).fill(file()),[tooLarge],[file('html')]]){
    const response=await receiveShare(request(files),scope,save);
    assert.equal(response.status,303);assert.ok(new URL(response.headers.get('location')).searchParams.has('share_error'));
  }
  assert.equal(saved,0);
  assert.throws(()=>validateCaptureFiles(Array(11).fill({size:SHARE_LIMITS.singleBytes}),SHARE_LIMITS),/合计 50 MiB/);
  assert.equal((await sharedImages(Array(8).fill(file()))).length,8);
});

test('sharing saves one isolated batch and redirects to the preview without any recognize or archive request',async()=>{
  const original=[file(),file(png,'','第二张.png')],batches=[];
  const response=await receiveShare(request(original),scope,async files=>{batches.push(files);return id;});
  assert.equal(batches.length,1);assert.equal(batches[0].length,2);
  assert.equal(response.status,303);assert.equal(response.headers.get('location'),scope+'?share='+id);
  assert.equal(response.headers.get('cache-control'),'no-store');
  assert.ok(validShareId(id));assert.equal(validShareId('../archive'),false);
});

test('storage and malformed request failures return controlled error redirects without disclosing internals',async()=>{
  const quota=await receiveShare(request(),scope,()=>{throw new DOMException('secret storage detail','QuotaExceededError');});
  assert.equal(new URL(quota.headers.get('location')).searchParams.get('share_error'),'storage');
  const invalid=await receiveShare(new Request(scope+'share-target',{method:'POST',body:'not multipart'}),scope,()=>id);
  assert.equal(new URL(invalid.headers.get('location')).searchParams.get('share_error'),'receive');
});

test('install manifest accepts only image files inside the plugin scope and ships real install icons',()=>{
  const manifest=JSON.parse(fs.readFileSync(new URL('../web/manifest.webmanifest',import.meta.url)));
  assert.equal(manifest.id,'/tools/sleepisle/');assert.equal(manifest.scope,manifest.id);assert.equal(manifest.start_url,manifest.id);
  assert.equal(manifest.share_target.method,'POST');
  assert.equal(manifest.share_target.enctype,'multipart/form-data');assert.equal(manifest.share_target.params.files[0].name,'images');
  assert.equal(new URL(manifest.share_target.action,'https://example.com').pathname,'/tools/sleepisle/share-target');
  for(const icon of manifest.icons){
    const url=new URL(icon.src,scope);
    assert.ok(url.href.startsWith(scope));
    assert.match(url.search,/^\?v=\d+$/);
    const file=url.pathname.slice(manifest.scope.length);
    const bytes=fs.readFileSync(new URL('../web/'+file,import.meta.url));
    assert.equal(bytes.toString('hex',0,8),'89504e470d0a1a0a');
    const size=Number(icon.sizes.split('x')[0]);
    assert.deepEqual([bytes.readUInt32BE(16),bytes.readUInt32BE(20)],[size,size]);
  }
});
