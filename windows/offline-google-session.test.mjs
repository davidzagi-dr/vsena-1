import test from 'node:test';
import assert from 'node:assert/strict';
import {createDesktopAuth} from './offline-cloud-auth.mjs';
function fixture({approved=true,invalid=false,identityError=false}={}){
 const calls=[];
 const client={auth:{
 async setSession(tokens){calls.push(['session',tokens]);return {error:invalid?new Error('invalid'):null};},
 async getUser(){calls.push('identity');return {data:{user:{id:'test-user'}},error:identityError?new Error('invalid'):null};},
 async signOut(options){calls.push(['logout',options]);}
 },from(table){assert.equal(table,'app_users');return {select(field){assert.equal(field,'user_id');return {eq(field,id){assert.equal(field,'user_id');assert.equal(id,'test-user');return {async maybeSingle(){calls.push('approval');return {data:approved?{user_id:id}:null};}};}};}};}};
 const auth=createDesktopAuth((_url,_key,options)=>{assert.equal(options.auth.persistSession,false);return client;});
 return {auth,client,calls};
}
test('Google handoff verifies server identity and approval',async()=>{
 const {auth,client,calls}=fixture();
 assert.deepEqual(await auth.acceptGoogleSession('synthetic-access','synthetic-refresh'),{client,userId:'test-user'});
 assert.deepEqual(calls,[['session',{access_token:'synthetic-access',refresh_token:'synthetic-refresh'}],'identity','approval']);
});
test('Google handoff rejects unapproved account and clears session',async()=>{
 const {auth,calls}=fixture({approved:false});
 await assert.rejects(auth.acceptGoogleSession('a','r'),/ni odobren/);
 assert.deepEqual(calls.at(-1),['logout',{scope:'local'}]);
});
test('invalid or missing Google credentials never reach approval',async()=>{
 for(const [options,a,r] of [[{invalid:true},'a','r'],[{identityError:true},'a','r'],[{},'','r']]){
 const {auth,calls}=fixture(options);
 await assert.rejects(auth.acceptGoogleSession(a,r));
 assert.ok(!calls.includes('approval'));
 assert.deepEqual(calls.at(-1),['logout',{scope:'local'}]);
 }
});
