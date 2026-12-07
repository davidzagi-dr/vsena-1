import {equal,mergeRecords} from './offline-record-merge.mjs';
// Transport is injected; no production network access.
export function createSyncEngine(state,transport){
 let active=null;
 async function cycle(){
  if(state.state.conflictDraft)throw Error('SYNC_CONFLICT: shranjen osnutek zahteva pregled.');
  const remote=await transport.read();
  if(!remote||!Number.isSafeInteger(remote.revision)||remote.revision<0||!remote.data)throw Error('Invalid remote state');
  if(!state.state.remote){await state.initialize(remote.data,remote.revision);return 'initialized';}
  if(state.state.pending){
   try{await state.reconcile(remote.data,remote.revision);}
   catch(e){if(!String(e.message).startsWith('SYNC_CONFLICT'))throw e;await state.mergeRemote(remote.data,remote.revision,mergeRecords);}
  }else if(remote.revision>state.state.remote.revision){
   await state.mergeRemote(remote.data,remote.revision,mergeRecords);
  }else if(remote.revision!==state.state.remote.revision||!equal(remote.data,state.state.remote.data))throw Error('SYNC_CONFLICT: invalid remote baseline');
  if(state.state.conflictDraft)throw Error('SYNC_CONFLICT: shranjen osnutek zahteva pregled.');
  if(!state.state.pending&&equal(state.state.local,state.state.remote.data))return 'synced';
  if(!state.state.pending)await state.begin();
  const pending=state.state.pending;
  const revision=await transport.write(pending.data,pending.revision);
  await state.confirm(revision);
  return equal(state.state.local,state.state.remote.data)?'synced':'pending';
 }
 return {sync(){if(!active)active=cycle().finally(()=>{active=null;});return active;}};
}
