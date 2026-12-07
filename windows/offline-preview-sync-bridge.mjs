import {openSyncEditor} from './offline-sync-editor.mjs';
import {createPreviewTransport} from './offline-preview-transport.mjs';
export function businessSnapshot(data){
 const snapshot=structuredClone(data);
 delete snapshot.previewPhotos;
 delete snapshot.previewPhotoDeletes;
 return snapshot;
}
// Separate local business storage remains authoritative in this preview.
export async function openPreviewSyncBridge({session,initialData,online,events,onStatus,timers}){
 const transport=createPreviewTransport(businessSnapshot(initialData));
 const editor=await openSyncEditor({session,transport,online,events,onStatus,timers});
 await editor.start();
 return {
 save(data){return editor.save(businessSnapshot(data));},
 flush(){return editor.flush();},
 close(){return editor.close();},
 readSimulatedCloud(){return transport.read();}
 };
}
