import {seal,open} from "./offline-vault.mjs";
// Adapter for an atomic durable store. The caller must await save before acknowledging edits.
export function offlineStore(storage,owner,password){
 if(!owner||!storage||typeof storage.getItem!=="function"||typeof storage.setItem!=="function")throw Error("Neveljavna shramba.");
 const key="kamenzagi:offline:v1:"+encodeURIComponent(owner);
 let queue=Promise.resolve();
 return {
  save(snapshot){
   const captured=JSON.parse(JSON.stringify(snapshot));
   const task=queue.then(async()=>{const record=await seal(owner,password,captured);await storage.setItem(key,JSON.stringify(record));});
   queue=task.catch(()=>{});return task;
  },
  async load(){await queue;const raw=await storage.getItem(key);return raw===null||raw===undefined?null:open(owner,password,JSON.parse(raw));},
  async flush(){await queue;}
 };
}
