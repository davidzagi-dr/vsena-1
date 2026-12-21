// Development adapter. Store encrypted records only.
export const openOfflineDatabase=()=>openDatabase("kamenzagi-encrypted-offline");
export const openRecoveryDatabase=()=>openDatabase("kamenzagi-isolated-recovery");
async function openDatabase(name){
 const db=await new Promise((resolve,reject)=>{
  const req=indexedDB.open(name,1);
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
 // The empty check and all encrypted inserts share one exclusive transaction.
 function installIfEmpty(entries){
  return new Promise((resolve,reject)=>{
   const tx=db.transaction("snapshots","readwrite"),store=tx.objectStore("snapshots");
   const count=store.count();
   let failure;
   count.onsuccess=()=>{
    try{
     if(count.result)throw Error("Obnovitveni profil ni prazen.");
     for(const [key,value] of entries)store.add(value,key);
    }catch(error){failure=error;tx.abort();}
   };
   tx.oncomplete=()=>resolve();
   tx.onabort=()=>reject(failure||tx.error||Error("Obnovitev prekinjena."));
  });
 }
 return {...(name==="kamenzagi-isolated-recovery"?{installIfEmpty}:{}),getItem:key=>run("readonly",s=>s.get(key)),setItem:(key,value)=>run("readwrite",s=>s.put(value,key)),removeItem:key=>run("readwrite",s=>s.delete(key)),close:()=>db.close()};
}
