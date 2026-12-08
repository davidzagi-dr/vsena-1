import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {createMobileOAuthHandoff} from './mobile-oauth-handoff.mjs';

const {createClient}=createRequire(new URL('../windows/package.json',import.meta.url))('@supabase/supabase-js');

const authority='https://auth-sandbox.example.test';
const callback='https://link-sandbox.example.test';
const state='a'.repeat(64);
const code='synthetic-code';
const key='sb_publishable_mobile_fixture';
const authorization=(redirect,challenge='b'.repeat(43))=>authority+'/auth/v1/authorize?'+new URLSearchParams({
 provider:'google',redirect_to:redirect,code_challenge:challenge,code_challenge_method:'s256'
});
const prepare=(overrides={})=>createMobileOAuthHandoff({authOrigin:authority,callbackOrigin:callback,openExternal:()=>{},state:()=>state,...overrides});
const pause=()=>new Promise(resolve=>setImmediate(resolve));

test('mobile handoff exchanges only the matched code through the real SDK PKCE verifier',async()=>{
 const openings=[],requests=[];
 const client=createClient(authority,key,{
  auth:{flowType:'pkce',detectSessionInUrl:false,persistSession:false,autoRefreshToken:false},
  global:{fetch:async(url,init)=>{
   assert.equal(String(url),authority+'/auth/v1/token?grant_type=pkce');
   const body=JSON.parse(init.body);requests.push(body);
   assert.equal(body.auth_code,code);
   const opened=new URL(openings[0]);
   assert.equal(createHash('sha256').update(body.code_verifier).digest('base64url'),opened.searchParams.get('code_challenge'));
   return Response.json({access_token:'fixture-access',refresh_token:'fixture-refresh',expires_in:3600,
    token_type:'bearer',user:{id:'fixture-user',aud:'authenticated'}});
  }}
 });
 const handoff=prepare({openExternal:url=>openings.push(url)});
 const session=handoff.begin(async redirectTo=>{
  const {data,error}=await client.auth.signInWithOAuth({provider:'google',options:{
   redirectTo,skipBrowserRedirect:true,queryParams:{prompt:'select_account'}
  }});
  assert.equal(error,null);
  return data.url;
 }).then(rawCode=>client.auth.exchangeCodeForSession(rawCode));
 await pause();
 let attempts=100;
 while(!openings.length && attempts-->0)await new Promise(resolve=>setTimeout(resolve,2));
 assert.equal(openings.length,1);
 const redirect=new URL(openings[0]).searchParams.get('redirect_to');
 assert.equal(redirect,callback+'/oauth/mobile/callback?kz_state='+state);
 assert.equal(handoff.receive(redirect.replace(state,'b'.repeat(64))+'&code='+code),false);
 assert.equal(handoff.receive(redirect+'&code='+code+'&code=other-code'),false);
 assert.equal(handoff.receive(redirect+'&access_token=secret&code='+code),false);
 assert.equal(handoff.receive(redirect+'&code='+code+'#fragment'),false);
 assert.equal(handoff.receive(redirect.replace('/oauth/mobile/callback','/oauth/mobile/callback/')+'&code='+code),false);
 assert.equal(handoff.receive(redirect.replace('.test','.test.evil')+'&code='+code),false);
 assert.equal(handoff.receive(redirect+'&code='+code),true);
 assert.equal(handoff.receive(redirect+'&code='+code),false);
 const {data,error}=await session;
 assert.equal(error,null);
 assert.equal(data.user.id,'fixture-user');
 assert.equal(requests.length,1);
});

test('rejects non-HTTPS/ambiguous setup and refuses untrusted browser destinations',async()=>{
 for(const bad of ['http://link.example.test','https://link.example.test/','https://link.example.test:8443',
  'https://link.example.test:443','https://user@link.example.test','https://127.0.0.1','https://myapp.local',
  'https://link.example.test#','https://link.example.test?','https://link.example.test.'])assert.throws(()=>prepare({callbackOrigin:bad}));
 assert.throws(()=>prepare({callbackOrigin:authority}));
 const opened=[];
 const handoff=prepare({openExternal:url=>opened.push(url)});
 const wrong=[
  url=>authorization(url).replace(authority,'https://attacker.example.test'),
  url=>authorization(url).replace('/auth/v1/authorize','/other'),
  url=>authorization(url).replace('provider=google','provider=github'),
  url=>authorization(url).replace('s256','plain'),
  url=>authorization(url).replace('s256','s256&code_challenge_method=s256'),
  url=>authorization(url)+'&scopes=https%3A%2F%2Fmail.google.com%2F',
  url=>authorization(url.replace(state,'b'.repeat(64))),
 ];
 for(const mutate of wrong)await assert.rejects(handoff.begin(mutate),/ni mogoče začeti/);
 assert.deepEqual(opened,[]);
});

test('ignores callbacks before browser launch and rejects stale, cancelled or denied operations',async()=>{
 let time=0, next;
 const handoff=prepare({now:()=>time,state:()=>next.repeat(64)});
 next='a';
 let authorize;
 const first=handoff.begin(redirect=>new Promise(resolve=>{authorize=()=>resolve(authorization(redirect));}));
 const firstResult=assert.rejects(first,/prekinjena/);
 assert.throws(()=>handoff.begin(authorization),/že poteka/);
 const callbackFor=value=>callback+'/oauth/mobile/callback?kz_state='+value.repeat(64);
 assert.equal(handoff.receive(callbackFor('a')+'&code='+code),false);
 handoff.cancel();
 await firstResult;
 authorize();
 await pause();
 assert.equal(handoff.receive(callbackFor('a')+'&code='+code),false);
 next='b';
 const second=handoff.begin(authorization);
 const secondResult=assert.rejects(second,/prekinjena/);
 await pause();
 assert.equal(handoff.receive(callbackFor('a')+'&code='+code),false);
 time=4*60*1000;
 assert.equal(handoff.receive(callbackFor('b')+'&code='+code),false);
 await secondResult;
 next='c';
 const third=handoff.begin(authorization);
 const thirdResult=assert.rejects(third,/prekinjena/);
 await pause();
 assert.equal(handoff.receive(callbackFor('c')+'&error=access_denied'),true);
 await thirdResult;
});

test('browser-open rejection clears the attempt without exposing the URL',async()=>{
 const handoff=prepare({openExternal:async()=>{throw Error('external diagnostic');}});
 await assert.rejects(handoff.begin(authorization),error=>error.message==='Mobilne Google prijave ni mogoče začeti.');
 assert.equal(handoff.receive(callback+'/oauth/mobile/callback?kz_state='+state+'&code='+code),false);
});
