import {offlineStore} from "./offline-store.mjs";
// Requires exclusive owner lock; one instance per session.
export function pendingIndex(storage,owner,password){
 const store=offlineStore(storage,"pending-attachments:"+owner,password);
 let queue=Promise.resolve();
 function serial(fn){const task=queue.then(fn);queue=task.catch(()=>{});return task;}
 async function read(){const snapshot=await store.load();return snapshot?.data?.ids??[];}
 async function change(id,add){
  if(typeof id!=="string"||!id)throw Error("Neveljaven ID priponke.");
  const ids=new Set(await read());
  if(add)ids.add(id);else ids.delete(id);
  await store.save({revision:0,data:{ids:[...ids]},baseline:{ids:[]}});
 }
 return {list:()=>serial(read),add:id=>serial(()=>change(id,true)),remove:id=>serial(()=>change(id,false))};
}
