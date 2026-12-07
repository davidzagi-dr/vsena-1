import {openAuthenticatedEditor} from './offline-authenticated-editor.mjs';
import {businessSnapshot} from './offline-preview-sync-bridge.mjs';
// No demo snapshot is uploaded on startup. The remote baseline must exist first.
export async function openAuthenticatedBusinessBridge(options){
 const editor=await openAuthenticatedEditor({...options,workspaceId:'windows-test'});
 try{await editor.start();if(!editor.data)throw Error('Podatki še niso preneseni.');}
 catch(error){await editor.close();throw error;}
 return {
 get data(){return structuredClone(editor.data);},
 save(data){return editor.save(businessSnapshot(data));},
 flush(){return editor.flush();},
 close(){return editor.close();}
 };
}
