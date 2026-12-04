// Development adapter. Store encrypted records only.
export async function openOfflineDatabase(){
 const db=await new Promise((resolve,reject)=>{
  const req=indexedDB.open("kamenzagi-encrypted-offline",1);
  req.onupgradeneeded=()=>req.result.createObjectStore("snapshots");
  req.onsuccess=()=>resolve(req.result);
  req.onerror=()=>reject(req.error);
  req.onblocked=()=>reject(Error("Shramba je blokirana."));
 });
 db.onversionchange=()=>db.close();
 function run(mode,operation){
  return new Promise((resolve,reject)=>{
   const tx=db.transaction("snapshots",mode);
   const req=operation(tx.objectStore("snapshots"));
   tx.oncomplete=()=>resolve(req.result??null);
   tx.onabort=()=>reject(tx.error||Error("Shranjevanje prekinjeno."));
   tx.onerror=()=>reject(tx.error||Error("Napaka shrambe."));
  });
 }
 return {getItem:key=>run("readonly",s=>s.get(key)),setItem:(key,value)=>run("readwrite",s=>s.put(value,key)),removeItem:key=>run("readwrite",s=>s.delete(key)),close:()=>db.close()};
}
