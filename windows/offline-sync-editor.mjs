import {mergeRecords,equal} from './offline-record-merge.mjs';
import {openSyncState} from './offline-sync-state.mjs';
import {createSyncEngine} from './offline-sync-engine.mjs';
import {createSyncController} from './offline-sync-controller.mjs';
export async function openSyncEditor({session,transport,online,events,onStatus,timers}){
 const state=await openSyncState(session);
 const engine=createSyncEngine(state,transport);
 const controller=createSyncController({engine,online,events,onStatus,timers});
 let tail=Promise.resolve(),closed=false,lastError=null;
 return {
 get data(){return state.state.local;},
 get conflictDraft(){return state.state.conflictDraft??null;},
 start(){return controller.start();},
 save(data,base){
 if(closed)return Promise.reject(Error('Shramba je zaprta.'));
 if(state.state.conflictDraft)return Promise.reject(Error('SYNC_CONFLICT: shranjen osnutek zahteva pregled.'));
 const snapshot=structuredClone(data),original=base===undefined?undefined:structuredClone(base);
 const task=tail.then(async()=>{try{if(original===undefined)await state.edit(snapshot);else await state.editFrom(original,snapshot,mergeRecords);lastError=null;}catch(error){lastError=error;throw error;}});
 tail=task.catch(()=>{});
 return task.then(()=>{void controller.tick();});
 },
 resolveConflict(expectedLocal,resolved){
  if(closed)return Promise.reject(Error('Shramba je zaprta.'));
  const expected=structuredClone(expectedLocal),snapshot=structuredClone(resolved);
  const task=tail.then(async()=>{await state.resolveConflict(expected,snapshot,equal);lastError=null;});
  tail=task.catch(()=>{});return task.then(()=>{void controller.resume();});
 },
 issueTestInvoice(id,year){
  if(closed||!online()||!transport.issueTestInvoice)return Promise.reject(Error('Testna izdaja ni na voljo.'));
  const task=tail.then(async()=>{
   if(lastError||state.state.conflictDraft)throw Error('Najprej razreši konflikt.');
   await controller.stop();
   try{
    const status=await engine.sync();
    if(status!=='synced'||state.state.pending)throw Error('Najprej sinhroniziraj osnutek.');
    await transport.issueTestInvoice(id,year);
    await engine.sync();
    if(!state.state.local.invoices.find(x=>x.id===id)?.number)throw Error('Izdaja ni potrjena.');
    return state.state.local;
   }finally{void controller.start();}
  });tail=task.catch(()=>{});return task;
 },
 async flush(){await tail;if(lastError)throw lastError;},
 async close(){closed=true;await tail;if(lastError){closed=false;throw lastError;}await controller.stop();await session.close();}
 };
}
