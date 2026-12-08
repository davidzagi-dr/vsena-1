import test from 'node:test';
import assert from 'node:assert/strict';
import {desktopUserAdmin} from './offline-user-admin.mjs';

function fixture(overrides={}){
 const rows=[{user_id:'owner',email:'admin@example.invalid',approved:true},{user_id:'other',email:'other@example.invalid',approved:false}];
 let caller='owner',member=true,reads=0,swap=false;
 const rpc=[];
 const client={auth:{async getSession(){return {data:{session:{user:{id:caller},access_token:'fixture'}}};}},
  from(){return {select(){return this;},eq(){return this;},async maybeSingle(){reads++;if(swap)caller='other';return {data:member?{user_id:'owner'}:null};}};},
  async rpc(method,args){rpc.push([method,args]);return {data:structuredClone(rows)};},
 };
 return {adapter:desktopUserAdmin({client,userId:'owner',isolated:true,online:()=>true,...overrides}),
  rpc,reads:()=>reads,setMember:value=>{member=value;},swapAfterMember:()=>{swap=true;}};
}
test('ordinary builds never call a user RPC; a revoked or switched session is denied before listing',async()=>{
 const outside=fixture({isolated:false});await assert.rejects(outside.adapter.list(),/skrbniku/);
 assert.equal(outside.reads(),0);assert.deepEqual(outside.rpc,[]);
 const revoked=fixture();revoked.setMember(false);await assert.rejects(revoked.adapter.list(),/skrbniku/);
 const swapped=fixture();swapped.swapAfterMember();await assert.rejects(swapped.adapter.list(),/skrbniku/);
 assert.deepEqual(revoked.rpc,[]);assert.deepEqual(swapped.rpc,[]);
});
test('a change needs a current server list and a different previously listed account',async()=>{
 const f=fixture();
 await assert.rejects(f.adapter.change('other',true));
 assert.deepEqual(f.rpc,[]);
 const rows=await f.adapter.list();
 rows[1].approved=true;
 await assert.rejects(f.adapter.change('owner',false));
 await assert.rejects(f.adapter.change('unknown',true));
 await assert.rejects(f.adapter.change('other',false));
 await f.adapter.change('other',true);
 await assert.rejects(f.adapter.change('other',true));
 assert.deepEqual(f.rpc,[['zagorc_users',undefined],['zagorc_approve',{target:'other',allow_access:true}]]);
});
