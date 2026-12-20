import test from 'node:test';
import assert from 'node:assert/strict';
import {openSyncState} from './offline-sync-state.mjs';
import {openLocalBusinessEditor} from './offline-local-business-editor.mjs';
import {unlockLocalBusiness} from './offline-local-unlock.mjs';
test('local edits survive restart without changing remote baseline',async()=>{
 let stored=null;
 const session={restore:async()=>structuredClone(stored),persist:async(data,baseline,revision)=>{stored=structuredClone({data,baseline,revision});},close:async()=>{}};
 const state=await openSyncState(session);
 const base={projects:[],clients:[],offers:[],invoices:[],calendarTasks:[],shoppingList:[],expenses:[]};
 await state.initialize(base,4);
 const unlocked=await unlockLocalBusiness('test-user','test-password',async(owner)=>{assert.equal(owner,'business-cloud-test:test-user');return session;});
 const editor=await openLocalBusinessEditor(unlocked.session);
 await editor.save({...base,projects:[{id:'p',name:'Offline'}]},base);
 await editor.close();
 const reopened=await openLocalBusinessEditor(session);
 assert.equal(reopened.data.projects[0].name,'Offline');
 assert.deepEqual(stored.data.remote,{data:base,revision:4});
 await reopened.close();
});
test('local unlock rejects uninitialized storage and closes session',async()=>{
 let closed=false;
 await assert.rejects(unlockLocalBusiness('test-user','test-password',async()=>({restore:async()=>null,close:async()=>{closed=true;}})));
 assert.equal(closed,true);
});
test('offline review survives a failed write and restart without replacing the remote baseline',async()=>{
 let stored,full=false;
 const session={
  restore:async()=>structuredClone(stored),
  persist:async(data,baseline,revision)=>{
   if(full)throw Error('Storage full');
   stored=structuredClone({data,baseline,revision});
  },close:async()=>{}
 };
 const base={projects:[{id:'p',notes:'Original',objectLocation:'Old'}]};
 const remote={projects:[{id:'p',notes:'Other',objectLocation:'B'}]};
 const local={projects:[{id:'p',notes:'Mine',objectLocation:'A'}]};
 const state=await openSyncState(session);
 await state.initialize(base,1);
 await state.edit(local);
 const {mergeRecords}=await import('./offline-record-merge.mjs');
 await assert.rejects(state.mergeRemote(remote,2,mergeRecords),/SYNC_CONFLICT/);
 const editor=await openLocalBusinessEditor(session);
 const choice=editor.previewKeepMine(editor.data,f=>f.key==='notes'?'theirs':'mine');
 full=true;
 await assert.rejects(editor.resolveConflict(editor.data,choice),/Storage full/);
 await assert.rejects(editor.flush(),/Storage full/);
 assert.deepEqual(editor.conflictDraft.data,local);
 full=false;
 const next=await openLocalBusinessEditor(session);
 assert.deepEqual(next.conflictDraft.data,local);
 await next.resolveConflict(next.data,choice);
 await next.close();
 const restored=await openLocalBusinessEditor(session);
 assert.equal(restored.conflictDraft,null);
 assert.deepEqual(restored.data.projects,[{id:'p',notes:'Other',objectLocation:'A'}]);
 assert.deepEqual(stored.data.remote,{revision:2,data:remote});
});
