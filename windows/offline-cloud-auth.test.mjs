import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createDesktopAuth} from './offline-cloud-auth.mjs';
function setup({approved=true,invalid=false}={}){
 let signouts=0,options;
 const client={auth:{async signInWithPassword(){return invalid?{error:new Error('invalid')}:{data:{user:{id:'u'}}};},async signOut(){signouts++;}},from(){return {select(){return this;},eq(){return this;},async maybeSingle(){return {data:approved?{user_id:'u'}:null};}};}};
 const auth=createDesktopAuth((_url,_key,o)=>{options=o;return client;});
 return {auth,client,options,get signouts(){return signouts;}};
}
test('approved account logs in and tokens are not persisted',async()=>{const t=setup();assert.equal((await t.auth.login('test@example.com','test')).userId,'u');assert.equal(t.options.auth.persistSession,false);await t.auth.logout();assert.equal(t.signouts,1);});
test('unapproved account is rejected and signed out',async()=>{const t=setup({approved:false});await assert.rejects(t.auth.login('test@example.com','test'),/ni odobren/);assert.equal(t.signouts,1);});
test('invalid credentials are rejected',async()=>{const t=setup({invalid:true});await assert.rejects(t.auth.login('test@example.com','test'),/ni uspela/);assert.equal(t.signouts,1);});
