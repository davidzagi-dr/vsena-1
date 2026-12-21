import {test} from 'node:test';
import assert from 'node:assert/strict';
import {profileEmail} from './offline-account-picker.mjs';
import {createDesktopAuth} from './offline-cloud-auth.mjs';

const identity={userId:'a',verifiedEmail:' A@example.invalid '};
const storage={getItem:key=>key==='windows-test-user:a@example.invalid'?'a':null};
test('Google profile uses the verified address and permits an empty selector',()=>{
 for(const expected of ['','a@Example.invalid'])assert.equal(profileEmail(identity,expected,storage),'a@example.invalid');
});
test('a different account cannot use the selected profile or replace its local mapping',()=>{
 assert.throws(()=>profileEmail(identity,'b@example.invalid',storage),/drug Google račun/);
 assert.throws(()=>profileEmail({...identity,userId:'b'},'',storage),/drugim lokalnim profilom/);
 assert.throws(()=>profileEmail({userId:'a'},'a@example.invalid',storage),/potrjena e-pošta/);
});
test('fresh and remembered Google login take email from the same verified user as approval',async()=>{
 const client={auth:{
  async exchangeCodeForSession(){return {data:{user:{email:'other@example.invalid'}}};},
  async refreshSession(){return {};},
  async getUser(){return {data:{user:{id:'a',email:'a@example.invalid'}}};}
 },from(){return {select(){return this;},eq(key,id){assert.equal(id,'a');return this;},async maybeSingle(){return {data:{user_id:'a'}};}};}};
 const auth=createDesktopAuth(()=>client);
 for(const result of [await auth.finishGoogleLogin('test'),await auth.resume('fixture','a')]){
  assert.equal(profileEmail(result,'a@example.invalid',storage),'a@example.invalid');
 }
});
