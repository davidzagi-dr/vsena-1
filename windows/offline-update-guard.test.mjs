import test from 'node:test';
import assert from 'node:assert/strict';
import {createUpdateGuard} from './offline-update-guard.mjs';
test('freeze occurs before asynchronous writes flush, then remains until explicit release',async()=>{
 const order=[];
 let finish;
 const g=createUpdateGuard({canFreeze:()=>true,cover(){order.push('cover');return ()=>order.push('uncover');},
  flush(){order.push('flush');return new Promise(resolve=>{finish=resolve;});}});
 const awaiting=g.prepare();
 assert.equal(g.active,true);
 assert.equal(g.ready(),false);
 assert.equal(await g.prepare(),false);
 assert.deepEqual(order,['cover','flush']);
 finish();
 assert.equal(await awaiting,true);
 assert.equal(g.ready(),true);
 assert.equal(g.release(),true);
 assert.equal(g.active,false);
 assert.equal(g.release(),false);
 assert.deepEqual(order,['cover','flush','uncover']);
});
test('editing or failed writes never produce a ready-to-restart state',async()=>{
 let safe=false,times=0,uncovered=0;
 const g=createUpdateGuard({canFreeze:()=>safe,cover(){times++;return ()=>uncovered++;},
  async flush(){throw Error('fixture write failed');}});
 assert.equal(await g.prepare(),false);assert.equal(times,0);
 safe=true;
 await assert.rejects(g.prepare(),/fixture/);
 assert.equal(g.ready(),false);assert.equal(uncovered,1);
});
test('new local write, conflict or lost overlay invalidates a prepared update',async()=>{
 let version=0,safe=true,visible=false,writes=true;
 const guard=createUpdateGuard({canFreeze:()=>safe,version:()=>version,
  cover(){visible=true;const release=()=>{visible=false;};release.intact=()=>visible;return release;},
  async flush(){if(writes)version++;}
 });
 assert.equal(await guard.prepare(),false);
 assert.equal(visible,false);assert.equal(guard.active,false);
 writes=false;
 for(const change of [()=>{version++;},()=>{safe=false;},()=>{visible=false;}]){
  safe=true;assert.equal(await guard.prepare(),true);assert.equal(guard.ready(),true);
  change();assert.equal(guard.ready(),false);assert.equal(guard.release(),true);
 }
});
