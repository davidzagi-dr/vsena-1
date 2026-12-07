import {test} from 'node:test';
import assert from 'node:assert/strict';
import {openSyncState} from './offline-sync-state.mjs';
function storage(){let saved=null;return {fail:false,async restore(){return saved&&structuredClone(saved);},async persist(data,baseline,revision){if(this.fail)throw Error('disk');saved=structuredClone({data,baseline,revision});}};}
test('first pull, pending upload and newer edits survive restart',async()=>{
 const disk=storage();let s=await openSyncState(disk);
 await assert.rejects(s.edit({n:1}));
 await s.initialize({n:0},42);
 await s.edit({n:1});await s.begin();await s.edit({n:2});
 s=await openSyncState(disk);
 assert.deepEqual(s.state.pending,{data:{n:1},revision:42});
 await assert.rejects(s.confirm(44));
 await s.confirm(43);
 assert.deepEqual(s.state,{local:{n:2},remote:{data:{n:1},revision:43},pending:null});
 await s.begin();assert.deepEqual(s.state.pending,{data:{n:2},revision:43});
});
test('failed local persistence does not acknowledge remote revision',async()=>{
 const disk=storage();const s=await openSyncState(disk);
 await s.initialize({n:0},5);await s.edit({n:1});await s.begin();
 disk.fail=true;await assert.rejects(s.confirm(6));assert.equal(s.state.remote.revision,5);
 disk.fail=false;await s.confirm(6);assert.equal(s.state.remote.revision,6);
});
test('initialization cannot overwrite an existing workspace',async()=>{
 const s=await openSyncState(storage());await s.initialize({n:0},1);
 await assert.rejects(s.initialize({n:99},2));assert.equal(s.state.local.n,0);
});

test('lost response: confirmed remote content preserves newer local edit',async()=>{
 const disk=storage();let s=await openSyncState(disk);
 await s.initialize({a:0,b:0},10);await s.edit({a:1,b:0});await s.begin();await s.edit({a:2,b:0});
 s=await openSyncState(disk);await s.reconcile({b:0,a:1},11);
 assert.equal(s.state.pending,null);assert.equal(s.state.remote.revision,11);assert.equal(s.state.local.a,2);
});
test('interrupted upload: unchanged remote permits retry of same pending snapshot',async()=>{
 const s=await openSyncState(storage());await s.initialize({n:0},5);await s.edit({n:1});await s.begin();
 await s.reconcile({n:0},5);assert.deepEqual(s.state.pending,{data:{n:1},revision:5});
});
test('remote conflict blocks retry without discarding local changes',async()=>{
 const s=await openSyncState(storage());await s.initialize({n:0},5);await s.edit({n:1});await s.begin();
 const before=s.state;await assert.rejects(s.reconcile({n:99},6),/SYNC_CONFLICT/);assert.deepEqual(s.state,before);
});
