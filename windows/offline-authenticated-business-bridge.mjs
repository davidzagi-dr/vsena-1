import {mergeRecords} from './offline-record-merge.mjs';
import {openAuthenticatedEditor} from './offline-authenticated-editor.mjs';
import {businessSnapshot} from './offline-preview-sync-bridge.mjs';
// No demo snapshot is uploaded on startup. The remote baseline must exist first.
export async function openAuthenticatedBusinessBridge(options){
 let editor;
 let lastSnapshot;
 editor=await openAuthenticatedEditor({...options,workspaceId:'windows-test',onStatus:status=>{
  options.onStatus?.(status);
  if(!editor?.data||!['initialized','synced','pending'].includes(status))return;
  const snapshot=structuredClone(editor.data);
  const serialized=JSON.stringify(snapshot);
  if(serialized!==lastSnapshot){lastSnapshot=serialized;options.onData?.(snapshot);}
 }});
 try{await editor.start();if(!editor.data)throw Error('Podatki še niso preneseni.');}
 catch(error){await editor.close();throw error;}
 return {
 get data(){return structuredClone(editor.data);},
 get conflictDraft(){return structuredClone(editor.conflictDraft);},
 previewKeepMine(expected,resolveField){const draft=editor.conflictDraft;if(!draft)throw Error('Ni konfliktnega osnutka.');return mergeRecords(draft.base,draft.data,businessSnapshot(expected),true,resolveField);},
 resolveConflict(expected,resolved){return editor.resolveConflict(businessSnapshot(expected),businessSnapshot(resolved));},
 save(data,base){return editor.save(businessSnapshot(data),base===undefined?undefined:businessSnapshot(base));},
 issueTestInvoice(id,year){return editor.issueTestInvoice(id,year);},
 flush(){return editor.flush();},
 close(){return editor.close();}
 };
}
