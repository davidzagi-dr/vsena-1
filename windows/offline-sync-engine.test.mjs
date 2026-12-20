import {test} from 'node:test';
import assert from 'node:assert/strict';
import {openSyncState} from './offline-sync-state.mjs';
import {createSyncEngine} from './offline-sync-engine.mjs';
const clone=structuredClone;
function disk(){let v;return {async restore(){return v&&clone(v);},async persist(data,baseline,revision){v=clone({data,baseline,revision});}};}
function cloud(){let v={data:{projects:[{id:'a',n:0},{id:'b',n:0}],clients:[]},revision:1};return {lost:false,writes:0,async read(){return clone(v);},async write(data,revision){if(revision!==v.revision)throw Error('SYNC_CONFLICT');v={data:clone(data),revision:revision+1};this.writes++;if(this.lost){this.lost=false;throw Error('network');}return v.revision;}};}
test('two devices merge independent edits',async()=>{const c=cloud(),a=await openSyncState(disk()),b=await openSyncState(disk());const x=createSyncEngine(a,c),y=createSyncEngine(b,c);await x.sync();await y.sync();const l=a.state.local,r=b.state.local;l.projects[0].n=1;r.projects[1].n=2;await a.edit(l);await b.edit(r);await x.sync();await y.sync();await x.sync();assert.deepEqual(a.state.local.projects.map(p=>p.n),[1,2]);assert.equal(c.writes,2);});
test('lost response recovered after restart without duplicate write',async()=>{const c=cloud(),d=disk();let a=await openSyncState(d),x=createSyncEngine(a,c);await x.sync();const l=a.state.local;l.projects[0].n=1;await a.edit(l);c.lost=true;await assert.rejects(x.sync(),/network/);a=await openSyncState(d);x=createSyncEngine(a,c);assert.equal(await x.sync(),'synced');assert.equal(c.writes,1);});
test('same record conflict preserves local and remote',async()=>{const c=cloud(),a=await openSyncState(disk()),b=await openSyncState(disk());const x=createSyncEngine(a,c),y=createSyncEngine(b,c);await x.sync();await y.sync();const l=a.state.local,r=b.state.local;l.projects[0].n=1;r.projects[0].n=2;await a.edit(l);await b.edit(r);await x.sync();await assert.rejects(y.sync(),/SYNC_CONFLICT/);assert.equal(b.state.conflictDraft.data.projects[0].n,2);assert.equal(b.state.local.projects[0].n,1);assert.equal((await c.read()).data.projects[0].n,1);});

import {createSyncController} from './offline-sync-controller.mjs';
test('offline changes survive restart and reconnect syncs all edited collections once',async()=>{
 const c=cloud(),d=disk();
 let a=await openSyncState(d);
 await createSyncEngine(a,c).sync();
 const b=await openSyncState(disk()),y=createSyncEngine(b,c);
 await y.sync();
 const local=a.state.local;
 for(const key of ['clients','calendarTasks','shoppingList','expenses'])local[key]=[{id:key+'-offline'}];
 await a.edit(local);
 a=await openSyncState(d);
 let connected=false;
 const events=new EventTarget();
 const controller=createSyncController({engine:createSyncEngine(a,c),online:()=>connected,events,timers:{setInterval(){return 1;},clearInterval(){}}});
 try{
 await controller.start();assert.equal(c.writes,0);
 connected=true;events.dispatchEvent(new Event('online'));await controller.tick();
 assert.equal(c.writes,1);
 await y.sync();
 for(const key of ['clients','calendarTasks','shoppingList','expenses'])assert.deepEqual(b.state.local[key],local[key]);
 await controller.tick();assert.equal(c.writes,1);
 }finally{await controller.stop();}
});

test('four devices converge on one project after offline edits, lost confirmation and restart',async()=>{
 const server=cloud();
 const changes=[{objectLocation:'Ljubljana'},{notes:'Izmera'},{deadline:'2027-01-18'},{name:'Police'}];
 const devices=[];
 for(const change of changes){
  const store=disk(),state=await openSyncState(store);
  await createSyncEngine(state,server).sync();
  const data=state.state.local;
  Object.assign(data.projects[0],change);
  await state.edit(data);
  devices.push(store);
 }
 for(const [index,store] of devices.entries()){
  const sync=createSyncEngine(await openSyncState(store),server);
  if(index===1){
   server.lost=true;
   await assert.rejects(sync.sync(),/network/);
  }else assert.equal(await sync.sync(),'synced');
 }
 for(const store of devices){
  const state=await openSyncState(store);
  assert.equal(await createSyncEngine(state,server).sync(),'synced');
  assert.deepEqual(state.state.local.projects,[Object.assign({id:'a',n:0},...changes),{id:'b',n:0}]);
  assert.equal(state.state.pending,null);
  assert.equal(state.state.conflictDraft,undefined);
 }
 assert.equal(server.writes,4);
});
