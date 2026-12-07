// Development-only sync state. No network or production credentials.
const copy=x=>JSON.parse(JSON.stringify(x));
const validRevision=x=>Number.isSafeInteger(x)&&x>=0;
export async function openSyncState(session){
 const restored=await session.restore();
 let sequence=restored?.revision??0;
 let state=restored?.data??{local:null,remote:null,pending:null};
 if(restored&&(!Object.hasOwn(state,'local')||!Object.hasOwn(state,'remote')||!Object.hasOwn(state,'pending')))throw Error('Ločena testna shramba je obvezna.');
 let tail=Promise.resolve();
 function change(fn){
  const task=tail.then(async()=>{
   const next=fn(copy(state));
   await session.persist(next,{},sequence+1);
   sequence++;state=next;return copy(state);
  });
  tail=task.catch(()=>{});return task;
 }
 return {
  get state(){return copy(state);},
  initialize(data,revision){const snapshot=copy(data);return change(s=>{
   if(s.local!==null||s.remote!==null||!validRevision(revision))throw Error('Začetno stanje ni veljavno.');
   return {local:snapshot,remote:{data:copy(snapshot),revision},pending:null};
  });},
  edit(data){const snapshot=copy(data);return change(s=>{if(!s.remote)throw Error('Najprej naloži oblak.');s.local=snapshot;return s;});},
  editFrom(base,data,merge){const original=copy(base),snapshot=copy(data);return change(s=>{
   if(s.conflictDraft)throw Error('SYNC_CONFLICT: shranjen osnutek zahteva pregled.');
   if(!s.remote)throw Error('Najprej naloži oblak.');
   try{s.local=merge(original,snapshot,s.local);}catch(error){if(!String(error.message).includes('SYNC_CONFLICT'))throw error;s.conflictDraft={base:original,data:snapshot,reason:String(error.message)};}return s;
  }).then(s=>{if(s.conflictDraft)throw Error(s.conflictDraft.reason);return s;});},
  resolveConflict(expectedLocal,resolved,equals){const expected=copy(expectedLocal),snapshot=copy(resolved);return change(s=>{
   if(!s.conflictDraft)throw Error('Ni konfliktnega osnutka.');
   if(!equals(expected,s.local))throw Error('SYNC_CONFLICT: podatki so se med pregledom spremenili.');
   if(!snapshot||typeof snapshot!=='object'||Array.isArray(snapshot))throw Error('Neveljavna rešitev.');
   s.local=snapshot;delete s.conflictDraft;return s;
  });},
  begin(){return change(s=>{if(!s.remote||s.pending)throw Error('Prenos že čaka ali oblak ni naložen.');s.pending={data:copy(s.local),revision:s.remote.revision};return s;});},
  reconcile(data,revision){const snapshot=copy(data);return change(s=>{
   if(!s.pending||!validRevision(revision))throw Error('Ni čakajočega prenosa.');
   const equal=(a,b)=>{if(a===b)return true;if(!a||!b||typeof a!=='object'||typeof b!=='object'||Array.isArray(a)!==Array.isArray(b))return false;const keys=Object.keys(a);return keys.length===Object.keys(b).length&&keys.every(k=>Object.hasOwn(b,k)&&equal(a[k],b[k]));};
   if(revision===s.pending.revision+1&&equal(snapshot,s.pending.data)){s.remote={data:snapshot,revision};s.pending=null;return s;}
   if(revision===s.pending.revision&&equal(snapshot,s.remote.data))return s;
   throw Error('SYNC_CONFLICT: potreben pregled sprememb.');
  });},
  mergeRemote(data,revision,merge){const snapshot=copy(data);return change(s=>{
   if(!s.remote||!validRevision(revision)||revision<=s.remote.revision)throw Error('Neveljavna oddaljena različica.');
   if(s.conflictDraft)throw Error('SYNC_CONFLICT: shranjen osnutek zahteva pregled.');
   try{const merged=merge(s.remote.data,s.local,snapshot);s.local=merged;}
   catch(error){if(!String(error.message).includes('SYNC_CONFLICT'))throw error;s.conflictDraft={base:copy(s.remote.data),data:copy(s.local),reason:String(error.message)};s.local=copy(snapshot);}
   s.remote={data:snapshot,revision};s.pending=null;return s;
  }).then(s=>{if(s.conflictDraft)throw Error(s.conflictDraft.reason);return s;});},
  confirm(revision){return change(s=>{if(!s.pending||!validRevision(revision)||revision!==s.pending.revision+1)throw Error('Neveljavna potrditev.');s.remote={data:s.pending.data,revision};s.pending=null;return s;});}
 };
}
