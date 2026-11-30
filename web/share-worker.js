import {isShareRequest,receiveShare} from './core/share-import.js';
import {saveSharedBatch} from './core/share-inbox.js';
const scope=new URL('./',self.location.href);
self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()));
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
self.addEventListener('fetch',event=>{
  if(isShareRequest(event.request,scope))event.respondWith(receiveShare(event.request,scope,saveSharedBatch));
  // Every other request, including account data and AI, goes to the network normally.
});
