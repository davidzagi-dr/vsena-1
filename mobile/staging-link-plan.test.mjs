import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,readdir,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {makeStagingLinkPlan,generateAssociationFiles,stagingAppId} from './staging-link-plan.mjs';
import {callbackPath} from './mobile-oauth-handoff.mjs';

const origin='https://auth-test.kamenzagi.example.test';
const authority='https://syntheticstaging.supabase.co';
const cert=Array(32).fill('AD').join(':');
const team='ABC123DE45';
const env={
 KAMENZAGI_INTEGRATION_BUILD:'1',
 KAMENZAGI_ISOLATED_ORIGIN:authority,
 KAMENZAGI_ALLOWED_STAGING_ORIGIN:authority,
 KAMENZAGI_ISOLATED_PUBLIC_KEY:'sb_publishable_synthetic_stage_fixture',
 KAMENZAGI_MOBILE_TEST_LINK_ORIGIN:origin,
 KAMENZAGI_ALLOWED_MOBILE_TEST_LINK_ORIGIN:origin,
 KAMENZAGI_MOBILE_TEST_APPLE_TEAM_ID:team,
 KAMENZAGI_MOBILE_TEST_ANDROID_SHA256:cert,
};
const stage=(overrides={})=>makeStagingLinkPlan({...env,...overrides});
const withOrigin=origin=>stage({KAMENZAGI_MOBILE_TEST_LINK_ORIGIN:origin,KAMENZAGI_ALLOWED_MOBILE_TEST_LINK_ORIGIN:origin});

test('native association files bind one staged app and one exact Android/iOS callback',()=>{
 const files=generateAssociationFiles(stage());
 const ios=JSON.parse(files['site/.well-known/apple-app-site-association']).applinks.details;
 const android=JSON.parse(files['site/.well-known/assetlinks.json']);
 assert.deepEqual(ios,[{appIDs:[team+'.'+stagingAppId],components:[{'/':callbackPath}]}]);
 assert.deepEqual(android,[{
  relation:['delegate_permission/common.handle_all_urls'],
  target:{namespace:'android_app',package_name:stagingAppId,sha256_cert_fingerprints:[cert]},
 }]);
 const host=new URL(origin).hostname;
 const intent=files['native/Android-app-link.xml'];
 assert.equal((intent.match(/<data /g)||[]).length,1);
 assert.ok(intent.includes(`android:scheme="https" android:host="${host}" android:path="${callbackPath}"`));
 assert.match(intent,/android:autoVerify="true"/);
 assert.doesNotMatch(intent,/pathPrefix|pathPattern|scheme="http"/);
 const entitlement=files['native/iOS-App.entitlements'];
 assert.ok(entitlement.includes('<string>applinks:'+host+'</string>'));
 assert.doesNotMatch(entitlement,/\*|\?mode=/);
 assert.match(files['site/oauth/mobile/callback.html'],/default-src 'none'/);
 assert.doesNotMatch(files['site/oauth/mobile/callback.html'],/<script|<iframe|http-equiv="refresh"/);
 assert.ok(!JSON.stringify(files).includes(env.KAMENZAGI_ISOLATED_PUBLIC_KEY));
 assert.ok(!JSON.stringify(files).includes('si.zagorc.kamenzagi.mobile.preview'));
});

test('staging cannot reuse production, loopback, an arbitrary link host or malformed signing metadata',()=>{
 assert.throws(()=>stage({KAMENZAGI_INTEGRATION_BUILD:'0'}));
 assert.throws(()=>stage({KAMENZAGI_ISOLATED_ORIGIN:'https://hxvwahlwcyztwzomfupy.supabase.co',
  KAMENZAGI_ALLOWED_STAGING_ORIGIN:'https://hxvwahlwcyztwzomfupy.supabase.co'}));
 assert.throws(()=>stage({KAMENZAGI_ISOLATED_PUBLIC_KEY:'sb_secret_not_public'}));
 assert.throws(()=>stage({KAMENZAGI_ISOLATED_ORIGIN:'http://127.0.0.1:7777',KAMENZAGI_ALLOWED_STAGING_ORIGIN:undefined}));
 assert.throws(()=>stage({KAMENZAGI_ALLOWED_MOBILE_TEST_LINK_ORIGIN:undefined}));
 assert.throws(()=>stage({KAMENZAGI_ALLOWED_MOBILE_TEST_LINK_ORIGIN:'https://auth-test.other.example.test'}));
 for(const bad of ['https://production.kamenzagi.example.test','https://auth-test.github.io',
  'https://auth-test.sub.github.io','https://auth-test.supabase.co','https://auth-test.example.test/',
  'https://auth-test.example.test:8443','http://auth-test.example.test','https://auth-test.example.test?debug=true',
  'https://auth-test.example.test#','https://auth-test.example.test@wrong.example.test'])assert.throws(()=>withOrigin(bad),bad);
 assert.throws(()=>stage({KAMENZAGI_MOBILE_TEST_APPLE_TEAM_ID:'A*.DE'}));
 assert.throws(()=>stage({KAMENZAGI_MOBILE_TEST_ANDROID_SHA256:'AD:00-"}'}));
 assert.throws(()=>stage({KAMENZAGI_MOBILE_TEST_APPLE_TEAM_ID:undefined,KAMENZAGI_MOBILE_TEST_ANDROID_SHA256:undefined}));
 const android=generateAssociationFiles(stage({KAMENZAGI_MOBILE_TEST_APPLE_TEAM_ID:undefined}));
 const ios=generateAssociationFiles(stage({KAMENZAGI_MOBILE_TEST_ANDROID_SHA256:undefined}));
 assert.equal(android['site/.well-known/apple-app-site-association'],undefined);
 assert.equal(ios['site/.well-known/assetlinks.json'],undefined);
});

test('CLI writes a fresh local tree without clobbering files or contacting a service',async t=>{
 const workspace=await mkdtemp(join(tmpdir(),'kz-native-links-'));
 t.after(()=>rm(workspace,{force:true,recursive:true}));
 const exe=fileURLToPath(new URL('./staging-link-plan.mjs',import.meta.url));
 const run=(target,variables)=>spawnSync(process.execPath,[exe,target],{env:{...process.env,...variables},encoding:'utf8'});
 const out=join(workspace,'fresh');
 assert.equal(run(out,{...env,KAMENZAGI_ALLOWED_MOBILE_TEST_LINK_ORIGIN:''}).status,1);
 assert.deepEqual(await readdir(workspace),[]);
 assert.equal(run(out,env).status,0);
 assert.match(await readFile(join(out,'site/.well-known/assetlinks.json'),'utf8'),/handle_all_urls/);
 const file=join(out,'keep.txt');
 await writeFile(file,'old');
 assert.equal(run(out,env).status,1);
 assert.equal(await readFile(file,'utf8'),'old');
});
