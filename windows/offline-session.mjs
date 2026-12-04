import {offlineStore} from "./offline-store.mjs";
import {openOfflineDatabase} from "./offline-indexeddb.mjs";
// Only call after verified online authorization or explicit local unlock.
// Does not grant server authorization or enable offline login by itself.
export async function createOfflineSession(owner,password){
 const storage=await openOfflineDatabase();
 const store=offlineStore(storage,owner,password);
 let closed=false;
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
  async close(){closed=true;try{await pending;}finally{storage.close();}}
 };
}
