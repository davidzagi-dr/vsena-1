const prefix='kamen-shell-'+self.registration.scope+'-';
const cacheName=prefix+'1';
const base=self.registration.scope;
const home=new URL('index.html',base).href;
const sdk='https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2';
const assets=['index.html','mobile-live.css','mobile-live.js','iskanje.js','obvestila.js','kamen.webmanifest'].map(path=>new URL(path,base).href).concat(sdk);
self.addEventListener('install',event=>event.waitUntil((async()=>{
 const cache=await caches.open(cacheName);
 await cache.addAll(assets.map(url=>new Request(url,{cache:'reload',credentials:'omit',mode:'cors'})));
 await self.skipWaiting();
})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
 for(const key of await caches.keys())if(key.startsWith(prefix)&&key!==cacheName)await caches.delete(key);
 await clients.claim();
})()));
self.addEventListener('fetch',event=>{
 const req=event.request;
 if(req.method!=='GET'||req.headers.has('authorization')||req.headers.has('range'))return;
 const url=new URL(req.url);
 const navigation=req.mode==='navigate'&&[base,home].includes(url.origin+url.pathname);
 if(!navigation&&!assets.includes(req.url))return;
 const key=navigation?home:req.url;
 event.respondWith((async()=>{
  let response;
  try{
   response=await fetch(req);
   if(response.ok){
    if(!response.redirected&&req.url===key&&response.type!=='opaque'){
     try{await (await caches.open(cacheName)).put(key,response.clone());}catch{}
    }
    return response;
   }
   if(response.status<500)return response;
  }catch{}
  return await (await caches.open(cacheName)).match(key,{ignoreVary:true})||response||Response.error();
 })());
});
self.addEventListener("push", event => {
  let data;
  try { data = event.data.json(); } catch { return; }
  const supported = ["project","deadline","task","important","invoice","backup","test"];
  if (!supported.includes(data.kind) || typeof data.id !== "string" || typeof data.owner !== "string") return;
  event.waitUntil(self.registration.showNotification(data.title || "kamenZAGI", {
    body: data.kind==="test" ? "Ta naprava prejema obvestila. Odpri Nastavitve." : "Odpri zapis v aplikaciji kamenZAGI.", tag: data.tag, data: {kind:data.kind,id:data.id,owner:data.owner}
  }));
});
self.addEventListener("notificationclick", event => {
  event.notification.close();
  const url = new URL("./", self.registration.scope);
  const data = event.notification.data;
  if (data) url.search = new URLSearchParams({obvestilo:data.kind,zapis:data.id,uporabnik:data.owner}).toString();
  event.waitUntil(clients.openWindow(url.href));
});