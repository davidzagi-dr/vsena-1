import {test} from 'node:test';
import assert from 'node:assert/strict';
import {openPreviewSyncBridge} from './offline-preview-sync-bridge.mjs';
test('preview bridge sends offline business changes on reconnect without photo metadata',async()=>{
 let stored,online=true,tick;
 const events=new EventTarget();
 const bridge=await openPreviewSyncBridge({session:{async restore(){return stored;},async persist(data,baseline,revision){stored=structuredClone({data,baseline,revision});},async close(){}},initialData:{projects:[]},online:()=>online,events,timers:{setInterval(fn){tick=fn;return 1;},clearInterval(){}}});
 online=false;
 await bridge.save({projects:[{id:'p'}],previewPhotos:[{id:'photo'}],previewPhotoDeletes:['old']});
 assert.deepEqual((await bridge.readSimulatedCloud()).data,{projects:[]});
 assert.deepEqual(stored.data.local,{projects:[{id:'p'}]});
 online=true;events.dispatchEvent(new Event('online'));
 await bridge.close();
 assert.deepEqual((await bridge.readSimulatedCloud()).data,{projects:[{id:'p'}]});
});
