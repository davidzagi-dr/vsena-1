import {test} from 'node:test';
import assert from 'node:assert/strict';
import {openCloudReader} from './offline-cloud-reader.mjs';
function setup(){
 let disk=null,remote={data:{projects:[{id:'p1'}]},revision:105};
 const session={async restore(){return disk;},async persist(data,baseline,revision){disk=structuredClone({data,baseline,revision});}};
 const client={auth:{async getUser(){return {data:{user:{id:'u'}}};}},from(){return {select(){return this;},eq(){return this;},async maybeSingle(){return {data:{user_id:'u'}};},async single(){return {data:structuredClone(remote)};}};},rpc(){throw Error('Unexpected write');}};
 return {session,client,userId:'u',setRemote(value){remote=value;}};
}
test('first cloud pull persists and restores offline',async()=>{const t=setup();const reader=await openCloudReader(t);assert.equal(reader.data,null);assert.deepEqual(await reader.refresh(),{projects:[{id:'p1'}]});assert.deepEqual((await openCloudReader(t)).data,reader.data);});
test('newer revision refreshes local copy, older revision rejected',async()=>{const t=setup();const reader=await openCloudReader(t);await reader.refresh();t.setRemote({data:{projects:[]},revision:106});assert.deepEqual(await reader.refresh(),{projects:[]});t.setRemote({data:{projects:[{id:'p1'}]},revision:105});await assert.rejects(reader.refresh(),/SYNC_CONFLICT/);assert.deepEqual(reader.data,{projects:[]});});

test('all business collections survive local restore and failed network refresh',async()=>{
 const t=setup();
 const data=Object.fromEntries(['clients','projects','offers','invoices','calendarTasks','shoppingList','expenses','priceList'].map(key=>[key,[{id:key+'-test'}]]));
 t.setRemote({data,revision:106});
 const reader=await openCloudReader(t);
 assert.deepEqual(await reader.refresh(),data);
 t.client.auth.getUser=async()=>{throw Error('Network offline');};
 const restored=await openCloudReader(t);
 assert.deepEqual(restored.data,data);
 await assert.rejects(restored.refresh(),/Network offline/);
 assert.deepEqual(restored.data,data);
});
