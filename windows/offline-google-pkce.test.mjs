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
