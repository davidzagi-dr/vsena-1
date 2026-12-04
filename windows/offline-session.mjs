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
 let pending=Promise.resolve();
 const check=()=>{if(closed)throw Error("Lokalna seja je zaprta.");};
 return {
  async restore(){check();await pending;return store.load();},
  persist(data,baseline,revision){
   check();
   if(!Number.isSafeInteger(revision)||revision<0)throw Error("Neveljavna različica.");
   const snapshot=JSON.parse(JSON.stringify({data,baseline,revision}));
   pending=store.save(snapshot);
   return pending;
  },
  close(){if(closing)return closing;closed=true;closing=(async()=>{try{await pending;await store.flush();}finally{try{storage.close();}finally{await release();}}})();return closing;}
 };
}
