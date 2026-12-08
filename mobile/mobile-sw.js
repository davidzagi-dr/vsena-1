// The generated prelude declares VERSION and the exact offline shell file list.
const scope=self.registration.scope;
const prefix='kamenzagi-mobile-shell:'+scope+':';
const cacheName=prefix+VERSION;
const assets=new Set(STATIC.map(name=>new URL(name,scope).href));
self.addEventListener('install',event=>{
 event.waitUntil((async()=>{
  const shell=await caches.open(cacheName);
  try{await shell.addAll([...assets].map(url=>new Request(url,{cache:'reload'})));}
  catch(error){await caches.delete(cacheName);throw error;}
 })());
});
self.addEventListener('activate',event=>{
 event.waitUntil((async()=>{
  for(const key of await caches.keys())if(key.startsWith(prefix)&&key!==cacheName)await caches.delete(key);
  await self.clients.claim();
 })());
});
self.addEventListener('fetch',event=>{
 const req=event.request;
 if(req.method!=='GET'||!req.url.startsWith(scope))return;
 const url=new URL(req.url);
 if(url.origin!==new URL(scope).origin)return;
 const key=req.mode==='navigate'&&url.href===scope?new URL('index.html',scope).href: url.href;
 if(!assets.has(key))return;
 event.respondWith(caches.open(cacheName).then(cache=>cache.match(key)).then(hit=>hit||fetch(req)));
});
