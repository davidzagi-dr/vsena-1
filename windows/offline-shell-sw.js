// Development-only service worker, scoped to /windows/ by default.
const CACHE="kamenzagi-offline-demo-v3";
const ASSETS=["./offline-demo.html","./offline-session.mjs","./offline-lock.mjs","./offline-store.mjs","./offline-vault.mjs","./offline-indexeddb.mjs","./offline-pending-index.mjs","./offline-attachment-pipeline.mjs","./offline-attachment-store.mjs","./offline-attachment.mjs","./offline-upload-queue.mjs","./offline-upload-transport.mjs"];
self.addEventListener("install",event=>event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(ASSETS))));
self.addEventListener("activate",event=>event.waitUntil(self.clients.claim()));
self.addEventListener("fetch",event=>{
 const url=new URL(event.request.url);
 if(event.request.method!=="GET"||url.origin!==self.location.origin||!ASSETS.some(path=>new URL(path,self.location.href).href===url.href))return;
 event.respondWith(caches.open(CACHE).then(async cache=>(await cache.match(event.request))||fetch(event.request)));
});
