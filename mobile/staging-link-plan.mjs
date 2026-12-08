import {mkdir,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {readGoogleBuildEnvironment} from '../windows/offline-google-build-config.mjs';
import {callbackPath,validateMobileCallbackOrigin} from './mobile-oauth-handoff.mjs';

// A permanently distinct native identity, never the default download or a release.
export const stagingAppId='si.zagorc.kamenzagi.mobile.integration';
const fingerprint=/^(?:[0-9A-F]{2}:){31}[0-9A-F]{2}$/;
const teamIdPattern=/^[A-Z0-9]{10}$/;
const androidAssociation='delegate_permission/common.handle_all_urls';

export function makeStagingLinkPlan(env){
 const {record,backend}=readGoogleBuildEnvironment(env);
 if(record.kind!=='isolated'||!backend.origin.startsWith('https://')||
     env.KAMENZAGI_ALLOWED_STAGING_ORIGIN!==backend.origin||
     !/^sb_publishable_[A-Za-z0-9_-]+$/.test(backend.publishableKey))
  throw Error('Mobilni Google preizkus potrebuje namenski HTTPS Supabase in njegov javni ključ.');
 const requested=env.KAMENZAGI_MOBILE_TEST_LINK_ORIGIN;
 if(!requested||requested!==env.KAMENZAGI_ALLOWED_MOBILE_TEST_LINK_ORIGIN)throw Error('Manjka izrecno odobren testni izvor mobilne povezave.');
 const origin=validateMobileCallbackOrigin(requested);
 const host=new URL(origin).hostname;
 // A dedicated subdomain makes publishing these association files less error-prone.
 if(!host.startsWith('auth-test.')||host.split('.').length<3||
    /(?:^|\.)(?:supabase\.co|github\.io)$/.test(host)||origin===backend.origin)
  throw Error('Mobilna povezava potrebuje ločeno poddomeno auth-test.');
 const teamID=env.KAMENZAGI_MOBILE_TEST_APPLE_TEAM_ID;
 if(teamID!==undefined&&!teamIdPattern.test(teamID))throw Error('Manjka veljaven Apple Team ID testnega paketa.');
 const androidSHA256=env.KAMENZAGI_MOBILE_TEST_ANDROID_SHA256;
 if(androidSHA256!==undefined&&!fingerprint.test(androidSHA256))throw Error('Manjka SHA-256 prstni odtis testnega Android podpisa.');
 if(!teamID&&!androidSHA256)throw Error('Podaj vsaj eno identiteto podpisa za testni paket.');
 return Object.freeze({origin,backendOrigin:backend.origin,host,teamID,androidSHA256,appId:stagingAppId,callbackPath});
}
export function generateAssociationFiles(plan){
 const {origin,host,teamID,appId,callbackPath:path,androidSHA256}=plan;
 const entitlement=`<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
 <key>com.apple.developer.associated-domains</key>
 <array><string>applinks:${host}</string></array>
</dict>
</plist>
`;
 const filter=`<intent-filter android:autoVerify="true">
 <action android:name="android.intent.action.VIEW" />
 <category android:name="android.intent.category.DEFAULT" />
 <category android:name="android.intent.category.BROWSABLE" />
 <data android:scheme="https" android:host="${host}" android:path="${path}" />
</intent-filter>
`;
 return Object.freeze({
  ...(androidSHA256?{'site/.well-known/assetlinks.json': JSON.stringify([{
   relation:[androidAssociation],
   target:{namespace:'android_app',package_name:appId,sha256_cert_fingerprints:[androidSHA256]},
  }],null,2)+'\n','native/Android-app-link.xml':filter}:{}),
  ...(teamID?{'site/.well-known/apple-app-site-association': JSON.stringify({applinks:{details:[{
   appIDs:[teamID+'.'+appId],components:[{'/':path}],
  }]}},null,2)+'\n','native/iOS-App.entitlements':entitlement}:{}),
  'site/oauth/mobile/callback.html':`<!doctype html><meta charset="utf-8"><meta name="referrer" content="no-referrer"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; base-uri 'none'; form-action 'none'"><meta name="robots" content="noindex"><title>kamenZAGI TEST</title><p>Vrni se v testno aplikacijo kamenZAGI in ponovi prijavo, če se ni odprla samodejno.</p>\n`,
  'SETUP.txt':`Staging only; do not merge files into the ordinary preview or production.
Associated host: ${origin}
Native staging app ID (both platforms): ${appId}
Allowed path: ${path}
Publish only the generated .well-known files as application/json on this exact host, with no redirects.
Serve the fallback .html at ${path}, with Cache-Control: no-store; Referrer-Policy: no-referrer.
Disable access logs containing the query for that route. Never serve a redirect or echo query values.
Add the Android intent-filter only to the staging MainActivity, verify it is not combined with a custom scheme.
Use iOS-App.entitlements only for staging Xcode targets with a matching Team ID and provisioning profile.
Confirm Android App Links / iOS Universal Links with the signed staging packages before enabling Google.
Supabase and Google settings were not changed. The default preview is unchanged.
`
 });
}
async function cli(){
 if(process.argv.length!==3||!process.argv[2])throw Error('Podaj nov imenik za izpis priprave testnih povezav.');
 const files=generateAssociationFiles(makeStagingLinkPlan(process.env));
 const out=resolve(process.argv[2]);
 // Don't clobber anything: the parent must already exist and the destination must not.
 await mkdir(out);
 for(const dir of ['site','site/.well-known','site/oauth','site/oauth/mobile','native'])await mkdir(join(out,dir));
 for(const [name,content] of Object.entries(files))await writeFile(join(out,name),content,{flag:'wx'});
 console.log('Prepared unpublished staging association files; no service was contacted.');
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url)cli().catch(error=>{console.error(error.message);process.exitCode=1;});
