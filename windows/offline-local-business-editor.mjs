import {openSyncState} from './offline-sync-state.mjs';
import {mergeRecords,equal} from './offline-record-merge.mjs';
import {businessSnapshot} from './offline-preview-sync-bridge.mjs';
export async function openLocalBusinessEditor(session){
 const state=await openSyncState(session);
 if(!state.state.remote||!state.state.local)throw Error('Najprej sinhroniziraj podatke.');
 let tail=Promise.resolve(),failure=null,closed=false;
 function enqueue(fn){
  if(closed)return Promise.reject(Error('Lokalna seja je zaprta.'));
  const task=tail.then(async()=>{try{const result=await fn();failure=null;return result;}catch(error){failure=error;throw error;}});
  tail=task.catch(()=>{});return task;
 }
 return {
  get data(){return state.state.local;},
  get conflictDraft(){return state.state.conflictDraft??null;},
  save(data,base){const snapshot=businessSnapshot(data),original=businessSnapshot(base);return enqueue(()=>state.editFrom(original,snapshot,mergeRecords));},
  previewKeepMine(expected,resolveField){const draft=state.state.conflictDraft;if(!draft)throw Error('Ni konfliktnega osnutka.');return mergeRecords(draft.base,draft.data,expected,true,resolveField);},
  resolveConflict(expected,resolved){return enqueue(()=>state.resolveConflict(expected,resolved,equal));},
  async flush(){await tail;if(failure)throw failure;},
  async close(){closed=true;await tail;if(failure){closed=false;throw failure;}await session.close();}
 };
}
