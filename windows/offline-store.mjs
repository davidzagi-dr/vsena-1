import {seal,open} from "./offline-vault.mjs";
// Development-only adapter for an atomic durable store.
// Never acknowledge a write until setItem's durable transaction completes.
export function offlineStore(storage,owner,password){
 if(typeof owner!=="string"||!owner||!storage||typeof storage.getItem!=="function"||typeof storage.setItem!=="function")throw Error("Neveljavna shramba.");
 const key="kamenzagi:offline:v1:"+encodeURIComponent(owner);
 let queue=Promise.resolve(),lastError=null;
 async function flush(){
  await queue;
  if(lastError)throw lastError;
 }
 return {
  save(snapshot){
   // Capture at invocation time, not when the queued write eventually starts.
   const captured=JSON.parse(JSON.stringify(snapshot));
   const task=queue.then(async()=>{
    try{
     const record=await seal(owner,password,captured);
     await storage.setItem(key,JSON.stringify(record));
     lastError=null;
    }catch(error){lastError=error;throw error;}
   });
   // Continue accepting later writes, but never silently report a failed flush.
   queue=task.catch(()=>{});
   return task;
  },
  flush,
  async load(){
   await flush();
   const raw=await storage.getItem(key);
   return raw===null||raw===undefined?null:open(owner,password,JSON.parse(raw));
  }
 };
}
