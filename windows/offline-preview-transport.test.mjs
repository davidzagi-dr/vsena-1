import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createPreviewTransport} from './offline-preview-transport.mjs';
test('simulated cloud preserves all collections and rejects stale writes',async()=>{
 const keys=['projects','clients','offers','invoices','calendarTasks','expenses','shoppingList'];
 const initial=Object.fromEntries(keys.map(k=>[k,[]]));
 const cloud=createPreviewTransport(initial);
 const next=Object.fromEntries(keys.map(k=>[k,[{id:k}]]));
 assert.equal(await cloud.write(next,0),1);
 await assert.rejects(cloud.write(initial,0),/SYNC_CONFLICT/);
 assert.deepEqual(await cloud.read(),{data:next,revision:1});
 const read=await cloud.read();read.data.projects.length=0;
 assert.deepEqual((await cloud.read()).data,next);
});
test('local photo metadata cannot enter simulated cloud',async()=>{
 const cloud=createPreviewTransport({projects:[]});
 for(const key of ['previewPhotos','previewPhotoDeletes']){
 await assert.rejects(cloud.write({projects:[],[key]:[]},0),/fotografije/);
 }
 assert.deepEqual(await cloud.read(),{data:{projects:[]},revision:0});
});
