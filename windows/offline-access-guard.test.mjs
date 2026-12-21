import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createAccessGuard,forgetOfflineAccess} from './offline-access-guard.mjs';
import {createSupabaseTransport} from './offline-supabase-transport.mjs';
import {createTestStorageTransport} from './offline-test-storage-transport.mjs';

function fixture(){
 let locks=0;
 const t={approval:{data:{user_id:'a'},status:200},locks:()=>locks};
 const client={
  auth:{async getUser(){return {data:{user:{id:'a'}}};}},
  from(){return {select(){return this;},eq(){return this;},async maybeSingle(){return t.approval;}};},
  storage:{from(){return {
   async download(){t.approval={data:null,status:200};return {data:new Blob(['private'])};},
   async info(){return {data:{}};}
  };}}
 };
 t.access=createAccessGuard(client,'a',()=>locks++);
 t.options={client,userId:'a',workspaceId:'windows-test'};
 return t;
}

test('failed verification blocks a request but a transient outage does not revoke offline access',async()=>{
 const t=fixture(),ok=t.approval;
 for(const response of [{status:503,data:null},{error:Error('timeout'),data:null},{status:0,data:null}]){
  t.approval=response;
  await assert.rejects(t.access(),/AUTH_REQUIRED/);
 }
 t.approval=ok;
 await t.access();
 assert.equal(t.locks(),0);
});
test('revocation during download discards the file and blocks later writes until a new login',async()=>{
 const t=fixture(),ok=t.approval;
 const files=createTestStorageTransport(t.options);
 const records=createSupabaseTransport({...t.options,allowWrite:true});
 await assert.rejects(files.download('p','f'),/AUTH_REQUIRED/);
 t.approval=ok;
 await assert.rejects(records.write({projects:[]},0),/AUTH_REQUIRED/);
 assert.equal(t.locks(),1);
});
test('a concurrent approval response cannot reopen a locked session',async()=>{
 const t=fixture(),ok=t.approval;
 let release;
 t.approval=new Promise(resolve=>{release=resolve;});
 const waiting=t.access();
 await new Promise(resolve=>setImmediate(resolve));
 t.approval={data:null,status:200};
 await assert.rejects(t.access(),/AUTH_REQUIRED/);
 release(ok);
 await assert.rejects(waiting,/AUTH_REQUIRED/);
 assert.equal(t.locks(),1);
});
test('only offline aliases of the revoked account are removed',()=>{
 const map=new Map([['windows-test-user:first','a'],['windows-test-user:father','b'],['windows-test-user:other','a'],['unrelated','a']]);
 forgetOfflineAccess({get length(){return map.size;},key:i=>[...map.keys()][i],getItem:k=>map.get(k),removeItem:k=>map.delete(k)},'a');
 assert.deepEqual([...map],[['windows-test-user:father','b'],['unrelated','a']]);
});
