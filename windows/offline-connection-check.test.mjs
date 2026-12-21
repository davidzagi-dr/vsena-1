import {test} from 'node:test';
import assert from 'node:assert/strict';
import {checkSharedWorkspace} from './offline-connection-check.mjs';

function fixture(){
 const state={data:{clients:[],projects:[{id:'secret',nested:{x:1,y:2}}],offers:[],invoices:[]},revision:8};
 let user='a',approved=true,reads=0;
 const client={
  auth:{async getUser(){return {data:{user:{id:user}}};}},
  from(table){return {
   select(){return this;},
   eq(key,id){assert.equal(id,table==='app_users'?'a':options.workspaceId);return this;},
   async maybeSingle(){return {data:approved?{user_id:'a'}:null};},
   async single(){reads++;options.onRead?.();return {data:state};}
  };}
 };
 const options={client,userId:user,workspaceId:'windows-test'};
 return {options,state,reads:()=>reads,switchUser:()=>user='b',revoke:()=>approved=false};
}

test('comparison detects same-size differences, ignores object key order and exposes no records',async()=>{
 const {options,state}=fixture();
 const local={...state.data,projects:[{nested:{y:2,x:1},id:'secret'}],clients:[{id:'secret'}]};
 const first=await checkSharedWorkspace(options,()=>local);
 assert.equal(first.revision,8);
 assert.deepEqual(first.rows.map(r=>r.equal),[false,true,true,true]);
 assert.ok(!JSON.stringify(first).includes('secret'));
 local.projects[0].nested.x=9;
 assert.equal((await checkSharedWorkspace(options,()=>local)).rows[1].equal,false);
 assert.equal(state.data.projects[0].nested.x,1);
});
test('existing workspace requires explicit read permission and never calls RPC',async()=>{
 const t=fixture();
 t.options.workspaceId='zagorc';
 await assert.rejects(checkSharedWorkspace(t.options,()=>t.state.data),/Isolated/);
 assert.equal(t.reads(),0);
 t.options.allowExistingRead=true;
 await checkSharedWorkspace(t.options,()=>t.state.data);
 assert.equal(t.reads(),1);
});
for(const action of ['switchUser','revoke']){
 test(action+' during download discards the response before local comparison',async()=>{
  const t=fixture();
  t.options.onRead=t[action];
  await assert.rejects(checkSharedWorkspace(t.options,()=>assert.fail()),/AUTH_REQUIRED/);
  assert.equal(t.reads(),1);
 });
}
test('invalid or incomplete snapshots never report agreement',async()=>{
 for(const data of [null,[],{},'bad',{clients:[],projects:[],invoices:[]}]){
  const t=fixture();
  t.state.data=data;
  await assert.rejects(checkSharedWorkspace(t.options,()=>data),/Invalid remote state/);
 }
});
