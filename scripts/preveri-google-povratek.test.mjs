import {test} from 'node:test';
import assert from 'node:assert/strict';
import {generateAssociationFiles,makeStagingLinkPlan} from '../mobile/staging-link-plan.mjs';
import {preveriPovratek} from './preveri-google-povratek.mjs';

const origin='https://auth-test.kamenzagi.example.test';
const backend='https://syntheticstaging.supabase.co';
const env={
 KAMENZAGI_INTEGRATION_BUILD:'1',
 KAMENZAGI_ALLOWED_STAGING_ORIGIN:backend,KAMENZAGI_ISOLATED_ORIGIN:backend,
 KAMENZAGI_ISOLATED_PUBLIC_KEY:'sb_publishable_test',
 KAMENZAGI_MOBILE_TEST_LINK_ORIGIN:origin,KAMENZAGI_ALLOWED_MOBILE_TEST_LINK_ORIGIN:origin,
 KAMENZAGI_MOBILE_TEST_ANDROID_SHA256:Array(32).fill('AB').join(':'),
 KAMENZAGI_MOBILE_TEST_APPLE_TEAM_ID:'ABC123DE45'
};
const plan=makeStagingLinkPlan(env);
const files=generateAssociationFiles(plan);
function fixture(change=()=>{}) {
 return async (url,options)=>{
  assert.equal(options.redirect,'error');
  assert.equal(options.credentials,'omit');
  assert.equal(new URL(url).origin,origin);
  assert.equal(new URL(url).search,'');
  const path=new URL(url).pathname;
  const html=path===plan.callbackPath;
  const result={body:files['site'+path+(html?'.html':'')],status:200,headers:{
   'Content-Type':html?'text/html; charset=utf-8':'application/json',
   'Cache-Control':'no-store','Referrer-Policy':'no-referrer'}};
  change(result,path);
  return new Response(result.body,result);
 };
}
test('obe podpisni identiteti in zasebna povratna stran',async()=>{
 assert.equal((await preveriPovratek(env,fixture())).length,3);
});
test('preusmeritev, drugačen podpis ali predpomnjenje prekinejo pripravo',async()=>{
 await assert.rejects(preveriPovratek(env,fixture(r=>r.status=302)),/odziv/);
 await assert.rejects(preveriPovratek(env,fixture(r=>r.body=r.body.replace('AB:','AC:'))),/Podpis/);
 await assert.rejects(preveriPovratek(env,fixture(r=>r.body=r.body.replace('ABC123DE45','AAA123DE45'))),/Podpis/);
 await assert.rejects(preveriPovratek(env,fixture(r=>r.headers['Cache-Control']='public')),/zasebnost/);
});
