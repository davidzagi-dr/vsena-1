import {test} from 'node:test';
import assert from 'node:assert/strict';
import {openSyncEditor} from './offline-sync-editor.mjs';
test('offline edits survive close and reconnect without duplicate upload',async()=>{
 let stored,remote={data:{projects:[]},revision:1},writes=0,connected=true;
 const session=()=>({async restore(){return structuredClone(stored);},async persist(data,baseline,revision){stored=structuredClone({data,baseline,revision});},async close(){}});
 const transport={async read(){return structuredClone(remote);},async write(data,revision){assert.equal(revision,remote.revision);remote={data:structuredClone(data),revision:revision+1};writes++;return remote.revision;}};
 const events=new EventTarget(),timers={setInterval(){return 1;},clearInterval(){}};
 const open=()=>openSyncEditor({session:session(),transport,online:()=>connected,events,timers});
 let editor=await open();await editor.start();connected=false;
 const first=editor.save({projects:[{id:'a'}]});
 const second=editor.save({projects:[{id:'a'},{id:'b'}]});
 await editor.close();await Promise.all([first,second]);assert.equal(writes,0);
 editor=await open();assert.equal(editor.data.projects.length,2);
 connected=true;await editor.start();await editor.close();
 assert.equal(writes,1);assert.equal(remote.data.projects.length,2);
});
test('failed local save is reported and never uploaded',async()=>{
 let fail=false,writes=0;
 const editor=await openSyncEditor({session:{async restore(){},async persist(){if(fail)throw Error('disk failure');},async close(){}},transport:{async read(){return {data:{projects:[]},revision:1};},async write(){writes++;}},online:()=>true,events:new EventTarget(),timers:{setInterval(){return 1;},clearInterval(){}}});
 await editor.start();fail=true;
 await assert.rejects(editor.save({projects:[{id:'a'}]}),/disk failure/);
 assert.deepEqual(editor.data,{projects:[]});await assert.rejects(editor.flush(),/disk failure/);await assert.rejects(editor.close(),/disk failure/);assert.equal(writes,0);fail=false;await editor.save({projects:[]});await editor.flush();await editor.close();
});
