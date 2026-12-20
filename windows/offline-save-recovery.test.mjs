import test from 'node:test';
import assert from 'node:assert/strict';
import {recoverableSave} from './offline-save-recovery.mjs';

test('a quota failure blocks exit until retry commits the immutable snapshot once',async()=>{
 const writes=[],states=[];
 let full=true,finish;
 const guard=recoverableSave({write:async data=>{
  if(full)throw new DOMException('full','QuotaExceededError');
  await new Promise(resolve=>{finish=resolve;});writes.push(data);
 },flush:async()=>{},report:s=>states.push(s)});
 const snapshot={projects:[{name:'Izmera'}]};
 await assert.rejects(guard.save(snapshot),/full/);
 snapshot.projects[0].name='Later';
 assert.equal(guard.unsafe,true);assert.equal(states.at(-1).quota,true);
 await assert.rejects(guard.flush(),/full/);
 full=false;
 const first=guard.retry(),second=guard.retry();
 assert.equal(first,second);
 finish();await guard.flush();
 assert.deepEqual(writes,[{projects:[{name:'Izmera'}]}]);
 assert.equal(guard.unsafe,false);
});
test('a later snapshot supersedes a failed save, including during flush',async()=>{
 let release,reject,flushed=0;
 const guard=recoverableSave({write:data=>new Promise((resolve,fail)=>{
  if(data===1)reject=fail;else release=resolve;
 }),flush:async()=>{flushed++;}});
 const old=guard.save(1);
 const closing=guard.flush();
 const next=guard.save(2);
 reject(Error('old'));await assert.rejects(old);
 assert.equal(guard.unsafe,true);assert.equal(flushed,0);
 release();await next;await closing;
 assert.equal(guard.unsafe,false);assert.equal(flushed,1);
});
test('a conflict remains under editor review and is never retried as a storage error',async()=>{
 let writes=0;
 const guard=recoverableSave({write(){writes++;throw Error('conflict');},conflict:()=>true,flush:async()=>{throw Error('review');}});
 await assert.rejects(guard.save({}),/conflict/);
 await guard.retry();
 await assert.rejects(guard.flush(),/review/);
 assert.equal(writes,1);
});
test('a new edit during a flush must finish before exit',async()=>{
 let writes=0,flushes=0;
 const guard=recoverableSave({write:async()=>{writes++;},flush:async()=>{
  if(++flushes===1)await guard.save('second');
 }});
 await guard.save('first');await guard.flush();
 assert.equal(writes,2);assert.equal(flushes,2);
});
