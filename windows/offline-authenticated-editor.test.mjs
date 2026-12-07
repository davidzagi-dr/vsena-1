import {test} from 'node:test';
import assert from 'node:assert/strict';
import {openAuthenticatedEditor} from './offline-authenticated-editor.mjs';
test('authenticated editor refuses production and missing workspace',async()=>{
 for(const workspaceId of ['zagorc','other-workspace','',undefined])await assert.rejects(openAuthenticatedEditor({workspaceId}),/ločena testna baza/);
});

test('approved identity pulls and uploads only isolated workspace after reconnect',async()=>{
 let remote={data:{projects:[]},revision:0},stored,online=true,writes=0;
 const client={auth:{async getUser(){return {data:{user:{id:'approved'}}};}},from(table){return {select(){return {eq(key,value){if(table==='app_users'){assert.equal(value,'approved');return {async maybeSingle(){return {data:{user_id:'approved'}};}};}assert.equal(table,'business_data');assert.equal(value,'windows-test');return {async single(){return {data:structuredClone(remote)};}};}};}};},async rpc(name,args){assert.equal(name,'save_business_data');assert.equal(args.p_id,'windows-test');assert.equal(args.p_revision,remote.revision);remote={data:structuredClone(args.p_data),revision:remote.revision+1};writes++;return {data:remote.revision};}};
 const events=new EventTarget();
 const editor=await openAuthenticatedEditor({client,userId:'approved',workspaceId:'windows-test',session:{async restore(){return stored;},async persist(data,baseline,revision){stored=structuredClone({data,baseline,revision});},async close(){}},online:()=>online,events,timers:{setInterval(){return 1;},clearInterval(){}}});
 await editor.start();assert.deepEqual(editor.data,{projects:[]});assert.equal(writes,0);
 online=false;await editor.save({projects:[{id:'p'}]});assert.equal(writes,0);
 online=true;events.dispatchEvent(new Event('online'));await editor.close();
 assert.equal(writes,1);assert.deepEqual(remote.data,{projects:[{id:'p'}]});
});

test('revoked approval blocks queued upload and retains local project',async()=>{
 let approved=true,online=true,stored,writes=0;
 const client={auth:{async getUser(){return {data:{user:{id:'u'}}};}},from(table){return {select(){return this;},eq(){return this;},async maybeSingle(){return {data:approved?{user_id:'u'}:null};},async single(){return {data:{data:{projects:[]},revision:0}};}};},async rpc(){writes++;return {data:1};}};
 const events=new EventTarget();
 const editor=await openAuthenticatedEditor({client,userId:'u',workspaceId:'windows-test',session:{async restore(){return stored;},async persist(data,baseline,revision){stored=structuredClone({data,baseline,revision});},async close(){}},online:()=>online,events,timers:{setInterval(){return 1;},clearInterval(){}}});
 await editor.start();online=false;await editor.save({projects:[{id:'offline'}]});approved=false;online=true;events.dispatchEvent(new Event('online'));await editor.close();
 assert.equal(writes,0);assert.deepEqual(stored.data.local,{projects:[{id:'offline'}]});
});

test('queued authenticated project survives close and reopen before reconnect',async()=>{
 let remote={data:{projects:[]},revision:0},stored,online=true,writes=0;
 const client={auth:{async getUser(){return {data:{user:{id:'approved'}}};}},from(table){return {select(){return {eq(key,value){if(table==='app_users'){assert.equal(value,'approved');return {async maybeSingle(){return {data:{user_id:'approved'}};}};}assert.equal(table,'business_data');assert.equal(value,'windows-test');return {async single(){return {data:structuredClone(remote)};}};}};}};},async rpc(name,args){assert.equal(name,'save_business_data');assert.equal(args.p_id,'windows-test');assert.equal(args.p_revision,remote.revision);remote={data:structuredClone(args.p_data),revision:remote.revision+1};writes++;return {data:remote.revision};}};
 const events=new EventTarget();
 const open=()=>openAuthenticatedEditor({client,userId:'approved',workspaceId:'windows-test',session:{async restore(){return stored;},async persist(data,baseline,revision){stored=structuredClone({data,baseline,revision});},async close(){}},online:()=>online,events,timers:{setInterval(){return 1;},clearInterval(){}}});
 let editor=await open();await editor.start();assert.deepEqual(editor.data,{projects:[]});assert.equal(writes,0);
 online=false;await editor.save({projects:[{id:'p'}]});assert.equal(writes,0);
 await editor.close();assert.equal(writes,0);editor=await open();await editor.start();assert.deepEqual(editor.data,{projects:[{id:'p'}]});
 online=true;events.dispatchEvent(new Event('online'));await editor.close();
 assert.equal(writes,1);assert.deepEqual(remote.data,{projects:[{id:'p'}]});
});
