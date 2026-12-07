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
 start(){return controller.start();},
 save(data){
 if(closed)return Promise.reject(Error('Shramba je zaprta.'));
 const snapshot=structuredClone(data);
 const task=tail.then(async()=>{try{await state.edit(snapshot);lastError=null;}catch(error){lastError=error;throw error;}});
 tail=task.catch(()=>{});
 return task.then(()=>{void controller.tick();});
 },
 async flush(){await tail;if(lastError)throw lastError;},
 async close(){closed=true;await tail;if(lastError){closed=false;throw lastError;}await controller.stop();await session.close();}
 };
}
