import {openSyncState} from './offline-sync-state.mjs';
import {createSyncEngine} from './offline-sync-engine.mjs';
import {createSyncController} from './offline-sync-controller.mjs';
export async function openSyncEditor({session,transport,online,events,onStatus,timers}){
 const state=await openSyncState(session);
 const engine=createSyncEngine(state,transport);
 const controller=createSyncController({engine,online,events,onStatus,timers});
 let tail=Promise.resolve(),closed=false;
 return {
 get data(){return state.state.local;},
 start(){return controller.start();},
 save(data){
 if(closed)return Promise.reject(Error('Shramba je zaprta.'));
 const snapshot=structuredClone(data);
 const task=tail.then(()=>state.edit(snapshot));
 tail=task.catch(()=>{});
 return task.then(()=>{void controller.tick();});
 },
 async close(){closed=true;await tail;await controller.stop();await session.close();}
 };
}
