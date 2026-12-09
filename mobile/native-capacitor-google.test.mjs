import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createCapacitorStagingGoogle} from './native-capacitor-google.mjs';
const authOrigin='https://stagingfixture.supabase.co';
const callback='https://auth-test.kamenzagi.example.test';
const key='sb_publishable_staging_fixture';
const stage={nativeGoogleStaging:true,callbackOrigin:callback,emails:['approved@example.invalid','notapproved@example.invalid']};
const config={origin:authOrigin,publishableKey:key};
const policy={integrationBuild:true,stagingOrigins:[authOrigin]};
function harness({email='approved@example.invalid',approved=true,identity='staging-test-id'}={}){
 const calls=[];
 let listener, opened;
 const capacitor={isNativePlatform:()=>true,getPlatform:()=>'ios',isPluginAvailable:name=>['Browser','App'].includes(name),
  Plugins:{App:{async addListener(type,fn){assert.equal(type,'appUrlOpen');listener=fn;return {remove(){listener=null;}};}},
   Browser:{async open({url}){opened=new URL(url);},async close(){calls.push('close');}}}};
 const createClient=(origin,publicKey,options)=>{
  assert.equal(origin,authOrigin);
  assert.equal(publicKey,key);
  assert.deepEqual(options.auth,{persistSession:false,autoRefreshToken:true,detectSessionInUrl:false,flowType:'pkce'});
  return {
   auth:{
    async signInWithOAuth({provider,options}){assert.equal(provider,'google');
     assert.equal(options.skipBrowserRedirect,true);
     assert.equal(options.scopes,undefined);
     calls.push('begin');
     return {data:{url:origin+'/auth/v1/authorize?'+new URLSearchParams({provider,redirect_to:options.redirectTo,
      code_challenge:'a'.repeat(43),code_challenge_method:'s256',prompt:'select_account'})}};
    },
    async exchangeCodeForSession(code){assert.equal(code,'test-auth-code');calls.push('code');return {error:null};},
    async getUser(){calls.push('getUser');return {data:{user:{id:identity,email}}};},
    async signOut({scope}){assert.equal(scope,'local');calls.push('signOut');return {};},
   },
   from(table){assert.equal(table,'app_users');calls.push('app_users');return {
    select(field){assert.equal(field,'user_id');return this;},
    eq(field,id){assert.equal(field,'user_id');assert.equal(id,identity);return this;},
    async maybeSingle(){return {data:approved?{user_id:identity}:null};},
   };},
  };
 };
 const build=(overrides={})=>createCapacitorStagingGoogle({capacitor,stage,googleBuild:{config,policy},createClient,...overrides});
 return {calls,capacitor,build,async sendReturn(){
  for(let i=0;!opened&&i<80;i++)await new Promise(r=>setTimeout(r,3));
  assert.ok(opened);
  listener({url:opened.searchParams.get('redirect_to')+'&code=test-auth-code'});
 }};
}
test('mobile staging signs in only through a native App Link and verifies server approval',async()=>{
 const h=harness();const m=h.build();
 const signIn=m.signIn();
 await h.sendReturn();
 assert.equal((await signIn).userId,'staging-test-id');
 assert.deepEqual(h.calls,['begin','code','getUser','app_users','close']);
});
test('native wrapper refuses accounts outside staging allowlist and accounts without server approval',async()=>{
 const h=harness({email:'different@example.invalid'});
 const denied=assert.rejects(h.build().signIn(),/ni na seznamu/);
 await h.sendReturn();
 await denied;
 assert.deepEqual(h.calls,['begin','code','getUser','signOut','close']);
 const a=harness({email:'notapproved@example.invalid',approved:false});
 const disallowed=assert.rejects(a.build().signIn(),/ni odobren/);
 await a.sendReturn();
 await disallowed;
 assert.deepEqual(a.calls,['begin','code','getUser','app_users','signOut','close']);
});
test('plain web, missing native plugins, default and production backends never open the native Google route',()=>{
 const h=harness();
 assert.equal(h.build({stage:undefined}),null);
 assert.equal(h.build({capacitor:{...h.capacitor,isNativePlatform:()=>false}}),null);
 assert.equal(h.build({capacitor:{...h.capacitor,isPluginAvailable:()=>false}}),null);
 assert.throws(()=>h.build({stage:{...stage,emails:['*']}}),/testnih računov/);
 assert.throws(()=>h.build({googleBuild:{config:{origin:'https://hxvwahlwcyztwzomfupy.supabase.co',publishableKey:key},policy}}),/ločen naslov/);
 assert.throws(()=>h.build({googleBuild:{config,policy:{integrationBuild:false}}}),/integracijskem paketu/);
 assert.deepEqual(h.calls,[]);
});
