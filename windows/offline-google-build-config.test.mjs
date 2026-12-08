import test from 'node:test';
import assert from 'node:assert/strict';
import {readGoogleBuildEnvironment,resolveGoogleBuildRecord} from './offline-google-build-config.mjs';

const env = {KAMENZAGI_INTEGRATION_BUILD:'1',KAMENZAGI_ISOLATED_ORIGIN:'http://127.0.0.1:54321',
  KAMENZAGI_ISOLATED_PUBLIC_KEY:'sb_publishable_fixture'};

test('separate build preserves backend and storage namespace through packaging',()=>{
  const selected=readGoogleBuildEnvironment(env);
  assert.deepEqual(resolveGoogleBuildRecord(JSON.parse(JSON.stringify(selected.record))),selected);
  assert.equal(selected.backend.origin,env.KAMENZAGI_ISOLATED_ORIGIN);
  assert.equal(selected.backend.storageNamespace,'integration:loopback-54321');
  assert.equal(readGoogleBuildEnvironment({}).record.kind,'default');
});
test('partial, malformed and production integration manifests fail closed',()=>{
  assert.throws(()=>readGoogleBuildEnvironment({KAMENZAGI_INTEGRATION_BUILD:'1'}));
  assert.throws(()=>readGoogleBuildEnvironment({...env,KAMENZAGI_INTEGRATION_BUILD:'0'}));
  assert.throws(()=>resolveGoogleBuildRecord(undefined));
  assert.throws(()=>resolveGoogleBuildRecord({kind:'isolated',policy:{integrationBuild:true,stagingOrigins:[]}}));
  assert.throws(()=>readGoogleBuildEnvironment({...env,KAMENZAGI_ISOLATED_ORIGIN:'https://hxvwahlwcyztwzomfupy.supabase.co',
    KAMENZAGI_ALLOWED_STAGING_ORIGIN:'https://hxvwahlwcyztwzomfupy.supabase.co'}));
});
test('staging requires a separate exact build allowlist entry',()=>{
  const staging={...env,KAMENZAGI_ISOLATED_ORIGIN:'https://isolatedfixture.supabase.co'};
  assert.throws(()=>readGoogleBuildEnvironment(staging));
  assert.equal(readGoogleBuildEnvironment({...staging,KAMENZAGI_ALLOWED_STAGING_ORIGIN:staging.KAMENZAGI_ISOLATED_ORIGIN}).backend.origin,
    staging.KAMENZAGI_ISOLATED_ORIGIN);
});
