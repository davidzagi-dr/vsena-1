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
