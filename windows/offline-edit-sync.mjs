import {createSyncEngine} from './offline-sync-engine.mjs';
import {createSyncController} from './offline-sync-controller.mjs';
import {openSyncState} from './offline-sync-state.mjs';
export async function openEditSync({session,transport,online,events,onStatus=()=>{},timers}){
 const state=await openSyncState(session);
 const engine=createSyncEngine(state,transport);
 const controller=createSyncController({engine,online,events,onStatus,timers});
 let closed=false,queue=Promise.resolve();
 return {
 get data(){return state.state.local;},
 start(){if(closed)throw Error('Closed');return controller.start();},
 save(data){
 if(closed)return Promise.reject(Error('Closed'));
 const snapshot=structuredClone(data);
 const job=queue.then(async()=>{
 if(!state.state.remote)throw Error('Initial download required');
 await state.edit(snapshot);
 onStatus('pending');
 });
 queue=job.catch(()=>{});
 return job;
 },
 sync(){return queue.then(()=>controller.tick());},
 async close(){closed=true;await queue;await controller.stop();}
 };
}
