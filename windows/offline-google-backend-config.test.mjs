import test from 'node:test';
import assert from 'node:assert/strict';
import {productionGoogleBackend,resolveDesktopGoogleBackend} from './offline-google-backend-config.mjs';
import {createDesktopAuth} from './offline-cloud-auth.mjs';

const integrationBuild = Object.freeze({integrationBuild:true,stagingOrigins:['https://syntheticstaging.supabase.co']});
const local = 'http://127.0.0.1:54321';
const staging = 'https://syntheticstaging.supabase.co';
const key = 'sb_publishable_synthetic-public-key';
const config = (origin=local,publishableKey=key) => ({origin,publishableKey});
const jwt = role => ['e30',Buffer.from(JSON.stringify({role})).toString('base64url'),'synthetic-signature'].join('.');

test('existing normal login does not switch backend and an override needs an integration build',()=>{
  assert.equal(resolveDesktopGoogleBackend(),productionGoogleBackend);
  assert.throws(()=>resolveDesktopGoogleBackend(undefined,integrationBuild),/Manjka ločen naslov/);
  assert.throws(()=>resolveDesktopGoogleBackend(config()),/samo v integracijskem/);
  assert.throws(()=>resolveDesktopGoogleBackend({...config(),integrationBuild:true}),/samo v integracijskem/);
  assert.throws(()=>resolveDesktopGoogleBackend(null,integrationBuild),/samo v integracijskem/);
});

test('loopback and exact approved staging use separate namespaces',()=>{
  const a=resolveDesktopGoogleBackend(config(),integrationBuild);
  const b=resolveDesktopGoogleBackend(config(staging,jwt('anon')),integrationBuild);
  assert.equal(a.origin,local);
  assert.equal(b.origin,staging);
  assert.notEqual(a.storageNamespace,b.storageNamespace);
  assert.notEqual(a.storageNamespace,productionGoogleBackend.storageNamespace);
  assert.ok(Object.isFrozen(a));
});

test('override fails closed before client creation for unapproved and deceptive origins',()=>{
  for(const origin of [
    productionGoogleBackend.origin,local+'/',local+'?x=1',local+'#x',local+'/auth',
    'http://127.0.0.2:54321','http://localhost:54321','http://127.1:54321',
    'http://127.0.0.1:80','http://127.0.0.1:99999','http://127.0.0.1.evil.invalid:54321',
    'http://name@127.0.0.1:54321','https://syntheticstaging.supabase.co.evil.invalid',
    'https://notallowed.supabase.co','http://syntheticstaging.supabase.co'
  ]) {
    assert.throws(()=>createDesktopAuth(()=>assert.fail('created a client for '+origin),config(origin),integrationBuild));
  }
});

test('rejects private and production keys without disclosing their value',()=>{
  for(const value of ['sb_secret_synthetic',jwt('service_role'),jwt('authenticated'),'not-a-key',productionGoogleBackend.publishableKey]){
    assert.throws(()=>resolveDesktopGoogleBackend(config(local,value),integrationBuild),
      {message:'Ločeno okolje mora uporabljati svoj javni ključ Supabase.'});
  }
});

test('isolated desktop auth uses approved fixture origin with unchanged session rules',()=>{
  let called=false;
  createDesktopAuth((origin,publicKey,opts)=>{
    called=true;
    assert.equal(origin,local);
    assert.equal(publicKey,key);
    assert.deepEqual(opts.auth,{persistSession:false,autoRefreshToken:true,detectSessionInUrl:false,flowType:'pkce'});
    return {};
  },config(),integrationBuild);
  assert.equal(called,true);
});
