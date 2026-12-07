import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createSupabaseTransport} from './offline-supabase-transport.mjs';
function setup(options={}){
 let calls=[];const client={auth:{async getUser(){return {data:{user:{id:options.user??'u'}}};}},from(table){return {select(){return this;},eq(){return this;},async maybeSingle(){return {data:options.denied?null:{user_id:'u'}};},async single(){calls.push('read');return {data:{data:{projects:[]},revision:3}};}};},async rpc(name,args){calls.push(args);return options.error?{error:{message:'network'}}:{data:options.revision??4};}};
 return {client,calls,transport:createSupabaseTransport({client,userId:'u',workspaceId:'test-only',allowWrite:options.write??true})};
}
test('approved user reads and writes expected revision',async()=>{const t=setup();assert.equal((await t.transport.read()).revision,3);assert.equal(await t.transport.write({projects:[]},3),4);assert.deepEqual(t.calls[1],{p_id:'test-only',p_data:{projects:[]},p_revision:3});});
test('unapproved user blocked before database access',async()=>{const t=setup({denied:true});await assert.rejects(t.transport.read(),/AUTH_REQUIRED/);await assert.rejects(t.transport.write({},3),/AUTH_REQUIRED/);assert.equal(t.calls.length,0);});
test('wrong identity blocked',async()=>{const t=setup({user:'other'});await assert.rejects(t.transport.read(),/AUTH_REQUIRED/);assert.equal(t.calls.length,0);});
test('production workspace and disabled writes blocked',async()=>{const t=setup({write:false});assert.throws(()=>createSupabaseTransport({client:t.client,userId:'u',workspaceId:'zagorc'}));await assert.rejects(t.transport.write({},3),/disabled/);assert.equal(t.calls.length,0);});
test('network error and wrong revision are not acknowledged',async()=>{await assert.rejects(setup({error:true}).transport.write({},3),/network/);await assert.rejects(setup({revision:9}).transport.write({},3),/Unconfirmed/);});
test('local photo metadata never uploaded',async()=>{const t=setup();await assert.rejects(t.transport.write({previewPhotos:[]},3),/Invalid upload/);assert.equal(t.calls.length,0);});

test('existing workspace opt-in permits read but never write',async()=>{const t=setup();const transport=createSupabaseTransport({client:t.client,userId:'u',workspaceId:'zagorc',allowExistingRead:true});assert.equal((await transport.read()).revision,3);await assert.rejects(transport.write({},3),/disabled/);assert.throws(()=>createSupabaseTransport({client:t.client,userId:'u',workspaceId:'zagorc',allowExistingRead:true,allowWrite:true}));assert.deepEqual(t.calls,['read']);});
