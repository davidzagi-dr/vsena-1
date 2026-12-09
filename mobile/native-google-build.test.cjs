const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const {join}=require('node:path');
const {test}=require('node:test');
const {build}=require('./build-preview.cjs');
const authority='https://nativefixture.supabase.co';
const callback='https://auth-test.kamenzagi.example.test';
const env={
 KAMENZAGI_INTEGRATION_BUILD:'1',
 KAMENZAGI_ISOLATED_ORIGIN:authority,
 KAMENZAGI_ALLOWED_STAGING_ORIGIN:authority,
 KAMENZAGI_ISOLATED_PUBLIC_KEY:'sb_publishable_native_build_fixture',
 KAMENZAGI_MOBILE_TEST_LINK_ORIGIN:callback,
 KAMENZAGI_ALLOWED_MOBILE_TEST_LINK_ORIGIN:callback,
 KAMENZAGI_MOBILE_TEST_ANDROID_SHA256:Array(32).fill('AD').join(':'),
 KAMENZAGI_MOBILE_TEST_EMAILS:'native.test@example.invalid',
};
test('native Google staging requires the compiled native flag, test host and explicit accounts',async()=>{
 await assert.rejects(build({nativeGoogle:true,env}),/separate integration/);
 const buildStage=overrides=>build({nativeGoogle:true,integration:true,env:{...env,...overrides}});
 await assert.rejects(buildStage({KAMENZAGI_MOBILE_TEST_EMAILS:'*'}),/testnih računov/);
 await assert.rejects(buildStage({KAMENZAGI_MOBILE_TEST_EMAILS:'native.test@example.invalid,NATIVE.TEST@example.invalid'}),/testnih računov/);
 await assert.rejects(buildStage({KAMENZAGI_ALLOWED_MOBILE_TEST_LINK_ORIGIN:undefined}),/odobren testni izvor/);
 await assert.rejects(buildStage({KAMENZAGI_ISOLATED_ORIGIN:'https://hxvwahlwcyztwzomfupy.supabase.co',
  KAMENZAGI_ALLOWED_STAGING_ORIGIN:'https://hxvwahlwcyztwzomfupy.supabase.co'}),/ločen naslov/);
 await buildStage({});
 const path=join(__dirname,'www-native-google');
 const html=await fs.readFile(join(path,'index.html'),'utf8');
 assert.match(html,/const mobileNativeGoogle=true;/);
 assert.match(html,/isPluginAvailable\?\.\(name\)===true/);
 assert.ok(html.includes("connect-src 'self' "+authority+";"));
 assert.doesNotMatch(html,/hxvwahlwcyztwzomfupy/);
 assert.ok(!html.includes(callback),'Callback host does not become a WebView network origin');
 await assert.rejects(fs.access(join(path,'mobile-sw.js')),error=>error.code==='ENOENT');
 const stage=await import('./www-native-google/mobile-native-google-config.mjs');
 assert.deepEqual(stage.default,{nativeGoogleStaging:true,callbackOrigin:callback,emails:['native.test@example.invalid']});
 const {createCapacitorStagingGoogle}=await import('./www-native-google/native-capacitor-google.mjs');
 assert.equal(createCapacitorStagingGoogle({stage:stage.default,capacitor:{isNativePlatform:()=>false}}),null);
});
