import test from 'node:test';
import assert from 'node:assert/strict';
import {openTestAttachmentQueue} from './offline-test-attachment-queue.mjs';
test('offline queued attachment survives reopening and drains once online',async()=>{
 const stored=new Map(),pending=new Set(),sent=[];
 let online=false;
 const events=new EventTarget(),timers={setInterval:()=>1,clearInterval:()=>{}};
 const session={configureAttachments({send,isOnline}){return {
 async enqueue(metadata,blob){stored.set(metadata.id,{metadata,blob});pending.add(metadata.id);},
 async load(id){return stored.get(id);},
 async drain(){if(!isOnline())return;for(const id of pending){await send(stored.get(id));pending.delete(id);}}
 };}};
 const open=()=>openTestAttachmentQueue({session,workspaceId:'windows-test',online:()=>online,events,timers,canUpload:async()=>true,send:async item=>sent.push(item)});
 const first=open();await first.save({id:'photo',projectId:'p',name:'photo.jpg'},new Blob(['test photo']));
 await first.close();assert.equal(sent.length,0);assert.equal(pending.size,1);
 const second=open();assert.equal(await (await second.load('photo')).blob.text(),'test photo');
 online=true;events.dispatchEvent(new Event('online'));await second.drain();await second.drain();
 assert.equal(sent.length,1);assert.equal(pending.size,0);await second.close();
});
