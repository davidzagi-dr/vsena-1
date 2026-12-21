import {pendingIndex} from "./offline-pending-index.mjs";
import {attachmentPipeline} from "./offline-attachment-pipeline.mjs";
import {acquireOfflineLock} from "./offline-lock.mjs";
import {offlineStore} from "./offline-store.mjs";
import {openOfflineDatabase} from "./offline-indexeddb.mjs";
// Only call after verified online authorization or explicit local unlock.
// Does not grant server authorization or enable offline login by itself.
export async function createOfflineSession(owner,password,openStorage=openOfflineDatabase,acquire=acquireOfflineLock){
 const release=await acquire(owner);
 let storage;
 try{storage=await openStorage();}catch(error){await release();throw error;}
 let store;
 try{store=offlineStore(storage,owner,password);}catch(error){try{storage.close();}finally{await release();}throw error;}
 let closed=false,closing=null;
 let pending=Promise.resolve(),pipeline=null,attachmentTail=Promise.resolve();
 const failedWrites=new Map();
 function runAttachment(fn){check();const task=attachmentTail.then(fn);attachmentTail=task.catch(()=>{});return task;}
 const check=()=>{if(closed)throw Error("Lokalna seja je zaprta.");};
 return {
  configureAttachments({send,canUpload,isOnline}){
   check();if(pipeline)throw Error("Priponke so že nastavljene.");
   pipeline=attachmentPipeline({storage,owner,password,pending:pendingIndex(storage,owner,password),send,canUpload,isOnline});
   return {pendingIds:()=>runAttachment(()=>pipeline.pendingIds()),cancelUpload:id=>runAttachment(()=>pipeline.cancelUpload(id)),enqueue:(metadata,blob)=>runAttachment(async()=>{try{await pipeline.enqueue(metadata,blob);failedWrites.delete(metadata?.id);}catch(error){failedWrites.set(metadata?.id,error);throw error;}}),cache:(metadata,blob)=>runAttachment(()=>pipeline.cache(metadata,blob)),remove:id=>runAttachment(()=>pipeline.remove(id)),load:id=>runAttachment(()=>pipeline.load(id)),drain:()=>runAttachment(()=>pipeline.drain())};
  },
  async restore(){check();await pending;return store.load();},
  persist(data,baseline,revision){
   check();
   if(!Number.isSafeInteger(revision)||revision<0)throw Error("Neveljavna različica.");
   const snapshot=JSON.parse(JSON.stringify({data,baseline,revision}));
   pending=store.save(snapshot);
   return pending;
  },
  close(){if(closing)return closing;closed=true;closing=(async()=>{try{await attachmentTail;await pending;await store.flush();if(failedWrites.size)throw new AggregateError([...failedWrites.values()],"Nekatere priponke niso shranjene.");}finally{try{storage.close();}finally{await release();}}})();return closing;}
 };
}
