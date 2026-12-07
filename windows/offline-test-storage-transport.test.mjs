import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createTestStorageTransport} from './offline-test-storage-transport.mjs';
function setup(){
 let approved=true,objects=new Map(),uploads=0;
 const client={auth:{async getUser(){return {data:{user:{id:'u'}}};}},from(){return {select(){return this;},eq(){return this;},async maybeSingle(){return {data:approved?{user_id:'u'}:null};}};},storage:{from(name){assert.equal(name,'windows-test-attachments');return {async upload(path,blob,options){assert.equal(options.upsert,false);uploads++;if(objects.has(path))return {error:{message:'Duplicate'}};objects.set(path,blob);return {data:{path}};},async download(path){return {data:objects.get(path)};}};}}};
 return {client,objects,get uploads(){return uploads;},revoke(){approved=false;},transport:createTestStorageTransport({client,userId:'u',workspaceId:'windows-test'})};
}
test('retry confirms same bytes without creating duplicate or overwriting',async()=>{
 const t=setup(),item={projectId:'p',id:'a',blob:new Blob(['photo'],{type:'image/png'})};
 await t.transport.send(item);await t.transport.send(item);
 assert.equal(t.objects.size,1);assert.equal(t.uploads,2);
 await assert.rejects(t.transport.send({...item,blob:new Blob(['different'])}),/ne ujema/);
 assert.equal(await t.objects.get('p/a').text(),'photo');
});
test('unapproved user and invalid path cannot upload',async()=>{
 const t=setup();await assert.rejects(t.transport.send({projectId:'../p',id:'a',blob:new Blob(['x'])}),/Neveljaven/);
 t.revoke();await assert.rejects(t.transport.send({projectId:'p',id:'a',blob:new Blob(['x'])}),/AUTH_REQUIRED/);
 assert.equal(t.uploads,0);
 assert.throws(()=>createTestStorageTransport({client:t.client,userId:'u',workspaceId:'zagorc'}),/ločena/);
});
