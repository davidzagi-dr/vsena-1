import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mobileMailbox} from './offline-mobile-mail.mjs';

const build={kind:'isolated',config:{origin:'http://127.0.0.1:8000',publishableKey:'sb_publishable_test'},
 policy:{integrationBuild:true,stagingOrigins:[]}};
function account(){
 const identity={userId:'a',approved:true};
 identity.client={auth:{async getUser(){return {data:{user:{id:'a'}}};}},from(){
  return {select(){return this;},eq(){return this;},async maybeSingle(){return {data:identity.approved?{user_id:'a'}:null};}};
 }};
 return identity;
}
test('mobile mail rejects non-isolated builds and all mutations before network access',async()=>{
 const user=account();
 assert.throws(()=>mobileMailbox({kind:'default'},user),/ločeno/);
 let requests=0;
 const mail=mobileMailbox(build,user,()=>{requests++;});
 for(const action of ['send','modify','connect','backup','unknown']){
  await assert.rejects(mail.request('gmail-api',{action},'fixture'),/samo branje/);
 }
 await assert.rejects(mail.request('drive-backup',{action:'status'},'fixture'),/samo branje/);
 assert.equal(requests,0);
});
test('revoked mail response is discarded and subsequent calls stay blocked',async()=>{
 const user=account();
 let count=0;
 const mail=mobileMailbox(build,user,async(url,options)=>{
  assert.equal(url,build.config.origin+'/functions/v1/gmail-api');
  assert.equal(options.redirect,'error');
  assert.equal(options.cache,'no-store');
  assert.equal(options.headers.Authorization,'Bearer fixture');
  count++;user.approved=false;
  return Response.json({ok:true,message:{snippet:'private'}});
 });
 await assert.rejects(mail.request('gmail-api',{action:'read'},'fixture'),/AUTH_REQUIRED/);
 user.approved=true;
 await assert.rejects(mail.request('gmail-api',{action:'list'},'fixture'),/AUTH_REQUIRED/);
 assert.equal(count,1);
});
test('invalid mail responses never expose raw server content',async()=>{
 const mail=mobileMailbox(build,account(),async()=>new Response('private'));
 await assert.rejects(mail.request('gmail-api',{action:'attachment'},'fixture'),/^Error: Pošte ni mogoče naložiti/);
});
