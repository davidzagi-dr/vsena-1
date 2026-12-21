import {equal,mergeRecords} from './offline-record-merge.mjs';
// Transport is injected; no production network access.
export function createSyncEngine(state,transport){
 let active=null;
 async function cycle(attempt=0,rejectedRevision=null){
  if(state.state.conflictDraft)throw Error('SYNC_CONFLICT: shranjen osnutek zahteva pregled.');
  const remote=await transport.read();
  if(!remote||!Number.isSafeInteger(remote.revision)||remote.revision<0||!remote.data)throw Error('Invalid remote state');
  // Never resend the same rejected snapshot against a stale read.
  if(rejectedRevision!==null&&remote.revision<=rejectedRevision)
   throw Error('SYNC_RETRY: čakam na novejšo različico.');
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
  let revision;
  try{revision=await transport.write(pending.data,pending.revision);}
  catch(error){
   if(!/\bSYNC_CONFLICT\b/.test(String(error?.message)))throw error;
   // Another device committed after read(). Re-read through the authorized
   // transport, including acknowledgement recovery and durable draft review.
   if(attempt>=2)throw Error('SYNC_RETRY: sočasno shranjevanje na drugi napravi.');
   return cycle(attempt+1,pending.revision);
  }
  await state.confirm(revision);
  return equal(state.state.local,state.state.remote.data)?'synced':'pending';
 }
 return {sync(){if(!active)active=cycle().finally(()=>{active=null;});return active;}};
}
