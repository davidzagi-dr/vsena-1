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

test('two devices share project-scoped deletion markers and retries are idempotent',async()=>{
 const rows=new Map();let approved=true;
 const client={auth:{async getUser(){return {data:{user:{id:'u'}}};}},from(table){
  if(table==='app_users')return {select(){return this;},eq(){return this;},async maybeSingle(){return {data:approved?{user_id:'u'}:null};}};
  assert.equal(table,'windows_test_attachment_deletions');
  let project;
  return {select(){return this;},eq(key,value){assert.equal(key,'project_id');project=value;return this;},order(){return this;},
   async range(start,end){return {data:[...rows.values()].filter(r=>r.project_id===project).sort((a,b)=>a.attachment_id.localeCompare(b.attachment_id)).slice(start,end+1)};},
   async insert(row){const key=row.project_id+'/'+row.attachment_id;if(rows.has(key))return {error:{code:'23505'}};rows.set(key,row);return {error:null};}};
 }};
 const a=createTestStorageTransport({client,userId:'u',workspaceId:'windows-test'});
 const b=createTestStorageTransport({client,userId:'u',workspaceId:'windows-test'});
 await a.markDeleted('p','photo');await a.markDeleted('p','photo');
 assert.deepEqual(await b.listDeletions('p'),['photo']);
 assert.deepEqual(await b.listDeletions('q'),[]);
 for(let i=0;i<101;i++)await a.markDeleted('q','a'+String(i).padStart(3,'0'));
 assert.equal((await b.listDeletions('q')).length,101);
 await assert.rejects(a.markDeleted('p','../bad'),/Neveljaven/);
 approved=false;
 await assert.rejects(b.listDeletions('p'),/AUTH_REQUIRED/);
 await assert.rejects(b.markDeleted('p','other'),/AUTH_REQUIRED/);
});
