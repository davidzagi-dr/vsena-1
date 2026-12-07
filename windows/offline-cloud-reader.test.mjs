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
