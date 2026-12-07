import {createSupabaseTransport} from './offline-supabase-transport.mjs';
import {openSyncState} from './offline-sync-state.mjs';
import {equal} from './offline-record-merge.mjs';

export async function openCloudReader({client,userId,session}){
 const transport=createSupabaseTransport({client,userId,workspaceId:'zagorc',allowExistingRead:true});
 const state=await openSyncState(session);
 let active=null;
 async function pull(){
  const remote=await transport.read();
  const current=state.state;
  if(!current.remote)await state.initialize(remote.data,remote.revision);
  else {
   if(current.pending||!equal(current.local,current.remote.data))throw Error('SYNC_CONFLICT: lokalne spremembe zahtevajo pregled.');
   if(remote.revision<current.remote.revision||(remote.revision===current.remote.revision&&!equal(remote.data,current.remote.data)))throw Error('SYNC_CONFLICT: neveljavna različica.');
   if(remote.revision>current.remote.revision)await state.mergeRemote(remote.data,remote.revision,(_base,_local,next)=>next);
  }
  return state.state.local;
 }
 return {get data(){return state.state.local;},refresh(){if(!active)active=pull().finally(()=>{active=null;});return active;}};
}
