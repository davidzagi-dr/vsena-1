const prefix='kamen-shell-'+self.registration.scope+'-';
const cacheName=prefix+'1';
const base=self.registration.scope;
const home=new URL('index.html',base).href;
const sdk='https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2';
const assets=['index.html','mobile-live.css','mobile-live.js','iskanje.js','obvestila.js','kamen.webmanifest'].map(path=>new URL(path,base).href).concat(sdk);
// Update the public app as one set. Never cache authenticated requests or callback URLs.
let refreshing;
function refreshShell(){
 if(!refreshing)refreshing=(async()=>{
  const cache=await caches.open(cacheName);
  const controller=new AbortController();
  const timeout=setTimeout(()=>controller.abort(),9000);
  try{
   const requests=assets.map(url=>new Request(url,{cache:'no-cache',credentials:'omit',mode:'cors',redirect:'error',signal:controller.signal}));
   await cache.addAll(requests);
  }finally{clearTimeout(timeout);}
 })().finally(()=>{refreshing=null;});
 return refreshing;
}
self.addEventListener('install',event=>event.waitUntil(refreshShell().then(()=>self.skipWaiting())));
self.addEventListener('message',event=>{
 if(!event.source?.url?.startsWith(base))return;
 if(event.data==='kz-check-shell'){
  event.waitUntil((async()=>{
   const cache=await caches.open(cacheName);
   const ready=(await Promise.all(assets.map(async url=>
    !!(await cache.match(url,{ignoreVary:true}))?.ok))).every(Boolean);
   event.ports?.[0]?.postMessage(ready);
  })().catch(()=>event.ports?.[0]?.postMessage(false)));
  return;
 }
 if(event.data!=='kz-refresh-shell')return;
 const port=event.ports?.[0];
 event.waitUntil(refreshShell().then(()=>port?.postMessage(true),()=>port?.postMessage(false)));
});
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
 // On a slow network use the last complete shell while the update finishes.
 const update=navigation&&self.navigator.onLine!==false?refreshShell().catch(()=>{}):null;
 if(update)event.waitUntil(update);
 event.respondWith((async()=>{
  const cache=await caches.open(cacheName);
  if(update){
   if(await cache.match(home,{ignoreVary:true}))
    await Promise.race([update,new Promise(done=>setTimeout(done,1500))]);
   else await update;
  }
  const cached=await cache.match(key,{ignoreVary:true});
  if(cached)return cached;
  return fetch(req);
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