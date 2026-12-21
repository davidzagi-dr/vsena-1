import test from 'node:test';
import assert from 'node:assert/strict';
import {openAttachmentCatalog} from './offline-attachment-catalog.mjs';
import {openTestAttachmentQueue} from './offline-test-attachment-queue.mjs';
import {createOfflineSession} from './offline-session.mjs';

test('confirmed deletion survives restart and repeated pulls do not rewrite it',async()=>{
 let stored,writes=0;
 const session={async restore(){return structuredClone(stored);},async persist(data,baseline,revision){writes++;stored=structuredClone({data,baseline,revision});}};
 const first=await openAttachmentCatalog(session);
 await first.add({id:'f',projectId:'p'});
 await first.markDeleted('f');
 assert.equal(first.pendingDeletes(),1);
 await first.applyDeletion('p','f');
 const second=await openAttachmentCatalog(session);
 await second.applyDeletion('p','f');
 assert.equal(writes,3);
 assert.deepEqual(second.deletionProjects(),[]);
 assert.equal(second.pendingDeletes(),0);
 assert.equal(second.isDeleted('f'),true);
});

test('restart cancels a deleted offline photo before sending and reports remaining encrypted uploads',async()=>{
 const map=new Map(),reports=[],sent=[];
 let online=false;
 const open=async()=>{
  const session=await createOfflineSession('photos','test-password-1234',async()=>({
   getItem:key=>map.get(key),setItem:(key,value)=>map.set(key,value),close(){}
  }),async()=>async()=>{});
  const queue=openTestAttachmentQueue({session,workspaceId:'windows-test',online:()=>online,
   catalog:{isDeleted:id=>online&&id==='removed'},onPending:n=>reports.push(n),
   events:new EventTarget(),timers:{setInterval(){},clearInterval(){}},
   canUpload:async()=>true,send:async item=>sent.push(item.id)});
  return {queue,async close(){await queue.close();await session.close();}};
 };
 const first=await open();
 for(const id of ['removed','kept'])await first.queue.save({id,projectId:'p',created:1,name:id},new Blob(['private']));
 await first.close();
 const second=await open();
 online=true;
 await second.queue.report();
 await second.queue.drain();
 await second.close();
 assert.deepEqual(sent,['kept']);
 assert.deepEqual(reports,[1,2,1,0]);
});
