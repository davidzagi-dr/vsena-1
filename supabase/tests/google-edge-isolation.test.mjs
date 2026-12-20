import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import test from 'node:test';
import {googleEnvironment, gmailScope, gmailFinishUrl, canMutateGmail, canOpenGmail} from '../functions/_shared/google-environment.ts';

const staging='https://abcdefghijklmnopqrst.supabase.co';
const prod='https://hxvwahlwcyztwzomfupy.supabase.co';
const inbox='fixture-stage@example.invalid';
const driveEmail='drive-stage@example.invalid';
const adminId='11111111-0000-4000-8000-000000000001';
const credentials={
 GOOGLE_CLIENT_ID:'synthetic-client',GOOGLE_CLIENT_SECRET:'fixture-secret',
 GMAIL_ENCRYPTION_KEY:Buffer.alloc(32,42).toString('base64'),
 DRIVE_CLIENT_ID:'synthetic-drive-client',DRIVE_CLIENT_SECRET:'fixture-drive-secret',
 SUPABASE_SERVICE_ROLE_KEY:'fixture-service-key',SUPABASE_ANON_KEY:'fixture-publishable-key',
};
const values={
 SUPABASE_URL:staging,KAMENZAGI_GOOGLE_ISOLATED:'1',
 KAMENZAGI_STAGING_SUPABASE_ORIGIN:staging,KAMENZAGI_STAGING_APP_URL:'https://staging.example.invalid/preview/',
 KAMENZAGI_STAGING_GMAIL_ACCOUNTS:inbox,KAMENZAGI_STAGING_DRIVE_ADMIN_ID:adminId,KAMENZAGI_STAGING_DRIVE_EMAIL:driveEmail,
 ...credentials,
};
const build = overrides=>googleEnvironment(key=>({...values,...overrides})[key]);

test('staging must name its exact backend and never falls back to production',()=>{
 for(const bad of [
  {KAMENZAGI_GOOGLE_ISOLATED:undefined},
  {KAMENZAGI_STAGING_SUPABASE_ORIGIN:staging+'.invalid'},
  {SUPABASE_URL:prod},
  {SUPABASE_URL:'http://kong:8000'},
  {SUPABASE_URL:staging+'/path'},
  {SUPABASE_URL:staging+'?other=1'},
  {KAMENZAGI_STAGING_APP_URL:'https://davidzagi-dr.github.io/elsewhere/'},
  {KAMENZAGI_STAGING_APP_URL:'https://staging.example.invalid/?continue=https://unsafe.invalid/'},
  {KAMENZAGI_STAGING_GMAIL_ACCOUNTS:'kamno.sestvo.zagorc1+alias@googlemail.com'},
  {KAMENZAGI_STAGING_DRIVE_EMAIL:'kamnosestvo.zagorc1@gmail.com'},
  {KAMENZAGI_STAGING_DRIVE_ADMIN_ID:'b1b7d463-f619-4358-8a31-9c87d1ad38cd'},
  {KAMENZAGI_STAGING_DRIVE_ADMIN_ID:undefined},
 ])assert.equal(build(bad),null,JSON.stringify(bad));
 const config=build();
 assert.equal(config.appOrigin,'https://staging.example.invalid');
 assert.equal(config.supabaseOrigin,staging);
 assert.equal(gmailFinishUrl(config,'connected'),'https://staging.example.invalid/preview/?gmail=connected');
 assert.equal(gmailScope(config),'https://www.googleapis.com/auth/gmail.readonly');
 assert.equal(canOpenGmail(config,inbox.toUpperCase()),true);
 assert.equal(canOpenGmail(config,'unknown@example.invalid'),false);
 assert.equal(canMutateGmail(config,'send'),false);
 assert.equal(canMutateGmail(config,'modify'),false);
});

test('production retains its existing callback, owner and scope absent an isolation request',()=>{
 const config=build({SUPABASE_URL:prod,KAMENZAGI_GOOGLE_ISOLATED:undefined});
 assert.equal(config.isolated,false);
 assert.equal(config.driveEmail,'kamnosestvo.zagorc1@gmail.com');
 assert.equal(gmailFinishUrl(config,'connected'),'https://davidzagi-dr.github.io/vsena-1/?gmail=connected');
 assert.equal(gmailScope(config),'https://www.googleapis.com/auth/gmail.modify');
 assert.equal(canMutateGmail(config,'send'),true);
});

let incarnation=0;
async function loadHandlers(t,overrides={},options={}){
 const handlers=[],sideEffects=[];
 const env={...values,...overrides};
 const factoryKey='__testEdgeCreateClient';
 const hooks=registerHooks({resolve(specifier,context,nextResolve){
  if(/^npm:@supabase\/supabase-js@/.test(specifier))return {
   shortCircuit:true,url:'data:text/javascript,export const createClient=(...a)=>globalThis.'+factoryKey+'(...a)',
  };
  return nextResolve(specifier,context);
 }});
 const original=globalThis.Deno,previousFactory=globalThis[factoryKey];
 globalThis.Deno={env:{get:key=>env[key]},serve(handler){handlers.push(handler);}};
 globalThis[factoryKey]=url=>{
  assert.equal(url,env.SUPABASE_URL);
  return {auth:{async getUser(){return {data:{user:{id:options.account??adminId}}};}},
   from(table){
    let action='select',owner;
    return {
     select(){return this;},eq(key,value){if(key==='user_id')owner=value;return this;},gt(){return this;},
     delete(){action='delete';return this;},
     async insert(row){sideEffects.push([table,'insert',row]);return {error:null};},
     async upsert(row){sideEffects.push([table,'upsert',row]);return {error:null};},
     async single(){return this.maybeSingle();},
     async maybeSingle(){
      if(table==='zagorc_drive_connection')return {data:sideEffects.findLast(([name])=>name===table)?.[2]??null};
      if(table==='app_users')return {data:{user_id:owner}};
      if(table==='gmail_connections'){
       assert.ok(owner);
       return {data:sideEffects.findLast(([name,,row])=>name===table&&row.user_id===owner)?.[2]??null};
      }
      if(table==='gmail_oauth_states'&&action==='delete')return {data:{user_id:options.account??adminId,code_verifier:'synthetic'}};
      if(table==='zagorc_drive_state'&&action==='delete')return {data:{state:'synthetic'}};
      throw Error('Unexpected fixture table: '+table);
     },
    };
   },
   async rpc(name){sideEffects.push(['rpc',name]);return {data:false};},
  };
 };
 t.after(()=>{hooks.deregister();globalThis.Deno=original;globalThis[factoryKey]=previousFactory;});
 await import('../functions/gmail-api/index.ts?fixture='+ ++incarnation);
 await import('../functions/drive-backup/index.ts?fixture='+incarnation);
 const [gmail,drive]=handlers;
 const post=(path,body,headers={})=>new Request(staging+'/functions/v1/'+path,{
  method:'POST',headers:{Authorization:'Bearer fixture-session','Content-Type':'application/json',...headers},body:JSON.stringify(body),
 });
 const callback=path=>new Request(staging+'/functions/v1/'+path+'?state=fixture&code=fixture');
 return {gmail,drive,post,callback,sideEffects};
}

test('misconfigured handlers refuse access without calling Google',async t=>{
 const h=await loadHandlers(t,{KAMENZAGI_GOOGLE_ISOLATED:undefined});
 t.mock.method(globalThis,'fetch',()=>{throw Error('unexpected network');});
 assert.equal((await h.gmail(h.callback('gmail-api'))).status,503);
 assert.equal((await h.drive(h.callback('drive-backup'))).status,503);
 assert.deepEqual(h.sideEffects,[]);
});

test('Gmail staging requests read-only consent and blocks writes; Drive staging never starts the scheduler',async t=>{
 const h=await loadHandlers(t);
 t.mock.method(globalThis,'fetch',()=>{throw Error('unexpected network');});
 for(const action of ['send','modify']){
  const response=await h.gmail(h.post('gmail-api',{action}));
  assert.equal(response.status,403);
 }
 assert.equal((await h.drive(h.post('drive-backup',{action:'scheduled'},{'X-Zagorc-Scheduler':'a'.repeat(64)}))).status,403);
 assert.deepEqual(h.sideEffects,[]);
 const response=await h.gmail(h.post('gmail-api',{action:'connect'}));
 assert.equal(response.status,200);
 const authorize=new URL((await response.json()).authorizationUrl);
 assert.equal(authorize.origin,'https://accounts.google.com');
 assert.equal(authorize.searchParams.get('redirect_uri'),staging+'/functions/v1/gmail-api');
 assert.equal(authorize.searchParams.get('scope'),'https://www.googleapis.com/auth/gmail.readonly');
 assert.equal(h.sideEffects[0][0],'gmail_oauth_states');
});

test('callback rejects even a verified unfamiliar Google account and accepts only explicitly selected fixture identities',async t=>{
 const h=await loadHandlers(t);
 let gmailAddress='unknown@example.invalid',driveAddress='unknown@example.invalid';
 t.mock.method(globalThis,'fetch',async input=>{
  const url=new URL(input);
  if(url.href==='https://oauth2.googleapis.com/token')return Response.json({access_token:'fixture-access',refresh_token:'fixture-refresh'});
  if(url.href==='https://gmail.googleapis.com/gmail/v1/users/me/profile')return Response.json({emailAddress:gmailAddress});
  if(url.href==='https://openidconnect.googleapis.com/v1/userinfo')return Response.json({email:driveAddress,email_verified:true});
  throw Error('Unexpected URL in mock: '+url.origin);
 });
 const failure=await h.gmail(h.callback('gmail-api'));
 assert.equal(failure.headers.get('Location'),'https://staging.example.invalid/preview/?gmail=profile_error');
 assert.equal((await h.drive(h.callback('drive-backup'))).status,403);
 assert.deepEqual(h.sideEffects,[]);
 gmailAddress=inbox;driveAddress=driveEmail;
 assert.equal((await h.gmail(h.callback('gmail-api'))).headers.get('Location'),'https://staging.example.invalid/preview/?gmail=connected');
 assert.equal((await h.drive(h.callback('drive-backup'))).status,200);
 assert.equal(h.sideEffects.find(([table])=>table==='gmail_connections')[2].gmail_email,inbox);
 assert.ok(h.sideEffects.find(([table])=>table==='zagorc_drive_connection')[2].encrypted_token);
});

test('staging Drive still requires its separate approved administrator',async t=>{
 const h=await loadHandlers(t,{}, {account:'22222222-0000-4000-8000-000000000001'});
 t.mock.method(globalThis,'fetch',()=>{throw Error('unexpected network');});
 assert.equal((await h.drive(h.post('drive-backup',{action:'restore-trial'}))).status,403);
 assert.equal((await h.drive(h.post('drive-backup',{action:'backup'}))).status,403);
 assert.deepEqual(h.sideEffects,[]);
});

test('dve prijavi ohranita ločeni šifrirani povezavi in po 401 osvežita samo pravo sejo',async t=>{
 const second='22222222-0000-4000-8000-000000000002';
 const users=new Map([[adminId,inbox],[second,'other@example.invalid']]);
 const options={account:adminId};
 const h=await loadHandlers(t,{KAMENZAGI_STAGING_GMAIL_ACCOUNTS:[...users.values()].join(',')},options);
 let renewals=0,repeat=false,refuse=false;
 t.mock.method(globalThis,'fetch',async(input,init)=>{
  const url=new URL(input);
  const id=options.account;
  if(url.href==='https://oauth2.googleapis.com/token'){
   const params=new URLSearchParams(init.body);
   if(params.get('grant_type')==='refresh_token'){
    assert.equal(params.get('refresh_token'),'fixture-'+id);
    renewals++;
    return Response.json({access_token:'access-'+id+'-'+renewals,expires_in:3600});
   }
   return Response.json({access_token:'callback-'+id,...(repeat?{}:{refresh_token:'fixture-'+id})});
  }
  assert.equal(url.origin,'https://gmail.googleapis.com');
  const bearer=new Headers(init.headers).get('authorization');
  assert.ok(bearer.includes(id));
  if(url.pathname.endsWith('/profile'))return Response.json({emailAddress:users.get(id)});
  assert.equal(url.pathname,'/gmail/v1/users/me/labels/INBOX');
  assert.equal(init.method,'GET');
  if(refuse){refuse=false;return Response.json({}, {status:401});}
  return Response.json({messagesUnread:id===adminId?3:7});
 });
 const count=async()=>await (await h.gmail(h.post('gmail-api',{action:'unreadCount'}))).json();
 for(const [id,email] of users){
  options.account=id;
  repeat=false;
  const connect=async()=>assert.match((await h.gmail(h.callback('gmail-api'))).headers.get('Location'),/gmail=connected$/);
  await connect();
  const saved=h.sideEffects.at(-1)[2];
  assert.equal(saved.gmail_email,email);
  assert.equal(saved.user_id,id);
  assert.ok(!saved.encrypted_refresh_token.includes('fixture-'));
  repeat=true;
  await connect();
  assert.equal(h.sideEffects.at(-1)[2].encrypted_refresh_token,saved.encrypted_refresh_token);
  assert.equal((await count()).count,id===adminId?3:7);
 }
 assert.equal(renewals,2);
 options.account=adminId;
 refuse=true;
 assert.equal((await count()).count,3);
 assert.equal(renewals,3);
 options.account=second;
 assert.equal((await count()).count,7);
 assert.equal(renewals,3);
});

test('parallel Gmail and Drive checks share only their own renewal and recover after errors',async t=>{
 const h=await loadHandlers(t);
 const attempts={gmail:0,drive:0};
 let mode='parallel';
 t.mock.method(globalThis,'fetch',async(input,init)=>{
  const url=new URL(input);
  if(url.href==='https://oauth2.googleapis.com/token'){
   const body=new URLSearchParams(init.body);
   const name=body.get('client_id')===credentials.DRIVE_CLIENT_ID?'drive':'gmail';
   if(body.get('grant_type')==='authorization_code')return Response.json({access_token:name,refresh_token:name+'-fixture'});
   assert.equal(body.get('grant_type'),'refresh_token');
   assert.equal(body.get('refresh_token'),name+'-fixture');
   assert.equal(init.redirect,'error');
   attempts[name]++;
   if(mode==='revoked')return Response.json({error:'invalid_grant'},{status:400});
   if(mode==='throttle')return Response.json({}, {status:429,headers:{'retry-after':'120'}});
   if(mode==='retry'&&attempts[name]===2)return Response.json({}, {status:503,headers:{'retry-after':'0'}});
   await new Promise(resolve=>setTimeout(resolve,25));
   return Response.json({access_token:name,expires_in:30});
  }
  const header=new Headers(init.headers).get('authorization');
  if(url.href==='https://gmail.googleapis.com/gmail/v1/users/me/profile'){
   assert.equal(header,'Bearer gmail');
   if(mode==='profile-down')return new Response('unavailable',{status:503});
   return Response.json({emailAddress:inbox});
  }
  assert.equal(url.href,'https://openidconnect.googleapis.com/v1/userinfo');
  assert.equal(header,'Bearer drive');
  return Response.json({email:driveEmail,email_verified:true});
 });
 assert.match((await h.gmail(h.callback('gmail-api'))).headers.get('Location'),/gmail=connected$/);
 assert.equal((await h.drive(h.callback('drive-backup'))).status,200);
 const connections=structuredClone(h.sideEffects);
 const check=async name=>{
  const path=name==='gmail'?'gmail-api':'drive-backup';
  const response=await h[name](h.post(path,{action:'status'}));
  return {status:response.status,...await response.json()};
 };
 const pair=()=>Promise.all([check('gmail'),check('drive')]);
 const all=await Promise.all([pair(),pair(),pair()]);
 assert.ok(all.flat().every(item=>item.connected===true));
 assert.deepEqual(attempts,{gmail:1,drive:1});
 mode='retry';
 assert.ok((await pair()).every(item=>item.connected===true&&!item.backupError));
 assert.deepEqual(attempts,{gmail:3,drive:3});
 mode='throttle';
 const [mail,drive]=await pair();
 assert.equal(mail.code,'refresh_unavailable');assert.equal(mail.status,503);
 assert.equal(drive.needsReconnect,false);assert.match(drive.backupError,/trenutno/);
 assert.deepEqual(attempts,{gmail:4,drive:4});
 mode='profile-down';assert.equal((await check('gmail')).code,'refresh_unavailable');
 mode='revoked';
 const [revokedMail,revokedDrive]=await pair();
 assert.equal(revokedMail.code,'reauthorization_required');assert.equal(revokedDrive.needsReconnect,true);
 mode='healthy';
 assert.ok((await pair()).every(item=>item.connected===true&&!item.backupError));
 assert.deepEqual(h.sideEffects,connections);
});

test('a replaced credential never inherits a pending exchange, including after failure',async()=>{
 const {refreshCoordinator}=await import('../functions/_shared/google-refresh.ts');
 const run=refreshCoordinator();
 let release;
 const first=run('a','old',()=>new Promise(resolve=>{release=resolve;}));
 assert.equal(run('a','old',()=>Promise.reject(Error('duplicate'))),first);
 assert.equal(await run('b','old',async()=>'other'),'other');
 assert.equal(await run('a','new',async()=>'new'),'new');
 release('old');assert.equal(await first,'old');
 await assert.rejects(run('a','new',async()=>{throw Error('offline');}),/offline/);
 assert.equal(await run('a','new',async()=>'back'),'back');
});

test('simultaneous rejected Gmail reads share a replacement and a repeated 401 never loops',async t=>{
 const h=await loadHandlers(t);
 let renewals=0,reads=0,blocked=false;
 t.mock.method(globalThis,'fetch',async(input,init)=>{
  const url=new URL(input);
  if(url.href==='https://oauth2.googleapis.com/token'){
   const grant=new URLSearchParams(init.body).get('grant_type');
   if(grant==='authorization_code')return Response.json({access_token:'callback',refresh_token:'fixture-refresh'});
   renewals++;
   return Response.json({access_token:'access-'+renewals,expires_in:3600});
  }
  assert.equal(url.origin,'https://gmail.googleapis.com');
  if(url.pathname.endsWith('/profile'))return Response.json({emailAddress:inbox});
  assert.equal(init.method,'GET');reads++;
  const auth=new Headers(init.headers).get('authorization');
  if(blocked||auth==='Bearer access-1')return Response.json({}, {status:401});
  return Response.json({messagesUnread:4});
 });
 await h.gmail(h.callback('gmail-api'));
 const read=async()=>await (await h.gmail(h.post('gmail-api',{action:'unreadCount'}))).json();
 const results=await Promise.all([read(),read(),read()]);
 assert.ok(results.every(item=>item.count===4));
 assert.equal(renewals,2);
 blocked=true;const before=reads;
 assert.equal((await read()).code,'refresh_unavailable');
 assert.equal(reads-before,2);assert.equal(renewals,3);
 blocked=false;assert.equal((await read()).count,4);assert.equal(renewals,4);
});
