import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createClient} from '@supabase/supabase-js';
import {createDesktopAuth} from './offline-cloud-auth.mjs';
import loopback from './google-loopback.cjs';

test('installed Supabase SDK exchanges a loopback code with its matching PKCE verifier',async()=>{
  let challenge,exchange=false;
  const user={id:'fixture',aud:'authenticated',role:'authenticated',email:'fixture@example.invalid',app_metadata:{},user_metadata:{},identities:[],created_at:new Date().toISOString()};
  const mockFetch=async (url,init)=>{
    const target=new URL(url);
    if(target.pathname==='/auth/v1/token'){
      const body=JSON.parse(init.body);
      assert.equal(body.auth_code,'fixture-code');
      assert.equal(createHash('sha256').update(body.code_verifier).digest('base64url'),challenge);
      exchange=true;
      return Response.json({access_token:'fixture-access',refresh_token:'fixture-refresh',expires_in:3600,token_type:'bearer',user});
    }
    if(target.pathname==='/auth/v1/user')return Response.json(user);
    if(target.pathname==='/rest/v1/app_users')return Response.json([{user_id:'fixture'}]);
    if(target.pathname==='/auth/v1/logout')return new Response(null,{status:204});
    throw Error('Unexpected request in isolated authentication test');
  };
  const auth=createDesktopAuth((url,key,options)=>createClient(url,key,{...options,global:{fetch:mockFetch}}));
  const flow=await loopback.openGoogleLoopback();
  try{
    const url=new URL(await auth.beginGoogleLogin(flow.redirectTo));
    challenge=url.searchParams.get('code_challenge');
    assert.match(challenge,/^[A-Za-z0-9_-]{43}$/);
    assert.equal(url.searchParams.get('code_challenge_method').toLowerCase(),'s256');
    assert.equal(url.searchParams.get('redirect_to'),flow.redirectTo);
    assert.equal((await fetch(flow.redirectTo+'?code=fixture-code')).status,200);
    const identity=await auth.finishGoogleLogin(await flow.result);
    assert.equal(identity.userId,user.id);
    assert.equal(exchange,true);
  }finally{flow.close();await auth.logout();}
});

test('integration Google auth uses an isolated loopback Supabase fixture, not the production backend',async()=>{
  const {createServer}=await import('node:http');
  const {once}=await import('node:events');
  const expectedPaths=[];
  let challenge;
  const user={id:'isolated-google-user',aud:'authenticated',role:'authenticated',email:'fixture@example.invalid',app_metadata:{},user_metadata:{},identities:[],created_at:new Date().toISOString()};
  const server=createServer(async (req,res)=>{
    const target=new URL(req.url,'http://127.0.0.1');
    expectedPaths.push(target.pathname);
    res.setHeader('content-type','application/json');
    if(target.pathname==='/auth/v1/token'){
      let text='';
      for await (const chunk of req) text+=chunk;
      const body=JSON.parse(text);
      if(body.auth_code!=='isolated-code' || createHash('sha256').update(body.code_verifier).digest('base64url')!==challenge){
        res.writeHead(400).end(JSON.stringify({msg:'Fixture PKCE mismatch'}));
        return;
      }
      res.end(JSON.stringify({access_token:'fixture-access',refresh_token:'fixture-refresh',expires_in:3600,token_type:'bearer',user}));
    }else if(target.pathname==='/auth/v1/user'){
      res.end(JSON.stringify(user));
    }else if(target.pathname==='/rest/v1/app_users'){
      res.end(JSON.stringify([{user_id:user.id}]));
    }else if(target.pathname==='/auth/v1/logout'){
      res.writeHead(204).end();
    }else{
      res.writeHead(404).end(JSON.stringify({error:'Unexpected fixture route'}));
    }
  });
  const listening=once(server,'listening');
  server.listen(0,'127.0.0.1');
  await listening;
  const origin='http://127.0.0.1:'+server.address().port;
  const auth=createDesktopAuth((url,key,options)=>createClient(url,key,{...options,global:{fetch:(input,init)=>{
    assert.equal(new URL(input).origin,origin);
    return fetch(input,init);
  }}}),{origin,publishableKey:'sb_publishable_fixture'},{integrationBuild:true});
  const flow=await loopback.openGoogleLoopback();
  try{
    const url=new URL(await auth.beginGoogleLogin(flow.redirectTo));
    assert.equal(url.origin,origin);
    challenge=url.searchParams.get('code_challenge');
    assert.match(challenge,/^[A-Za-z0-9_-]{43}$/);
    assert.equal((await fetch(flow.redirectTo+'?code=isolated-code')).status,200);
    assert.equal((await auth.finishGoogleLogin(await flow.result)).userId,user.id);
    assert.deepEqual(expectedPaths,['/auth/v1/token','/auth/v1/user','/rest/v1/app_users']);
  }finally{
    flow.close();
    try { await auth.logout(); } finally { await new Promise(resolve=>server.close(resolve)); }
  }
});
