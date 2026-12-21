const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const {join}=require('node:path');
const appId='si.zagorc.kamenzagi.mobile.integration';
const callbackPath='/oauth/mobile/callback';
function validatePlan(plan){
 assert.equal(plan.appId,appId);
 assert.match(plan.host,/^auth-test\.(?:[a-z][a-z0-9-]*\.)+[a-z][a-z-]+$/);
 assert.equal(plan.origin,'https://'+plan.host);
 assert.equal(plan.callbackPath,callbackPath);
}
function patchAndroidManifest(xml,plan){
 validatePlan(plan);
 assert.match(xml,/android:allowBackup="(?:true|false)"/);
 let guarded=xml.replace(/android:allowBackup="(?:true|false)"/,'android:allowBackup="false"');
 if(!guarded.includes('android:usesCleartextTraffic='))guarded=guarded.replace('<application','<application android:usesCleartextTraffic="false"');
 assert.match(guarded,/android:usesCleartextTraffic="false"/);
 const activities=[...guarded.matchAll(/<activity\b[^>]*\bandroid:name="\.MainActivity"[^>]*>[\s\S]*?<\/activity>/g)];
 assert.equal(activities.length,1,'Expected a single staging MainActivity.');
 const activity=activities[0][0];
 const change=activity.replace(/<intent-filter\b[^>]*>[\s\S]*?<\/intent-filter>/g,entry=>entry.includes('android.intent.action.VIEW')?'':entry);
 const link=`<intent-filter android:autoVerify="true">
                <action android:name="android.intent.action.VIEW" />
                <category android:name="android.intent.category.DEFAULT" />
                <category android:name="android.intent.category.BROWSABLE" />
                <data android:scheme="https" android:host="${plan.host}" android:path="${callbackPath}" />
            </intent-filter>`;
 return guarded.replace(activity,change.replace(/\s*<\/activity>/,'\n            '+link+'\n        </activity>'));
}
function patchAppleProject(pbx,plan){
 validatePlan(plan);
 assert.match(plan.teamID||'',/^[A-Z0-9]{10}$/);
 const marker='PRODUCT_BUNDLE_IDENTIFIER = '+appId+';';
 const match=pbx.split(marker).length-1;
 assert.ok(match>=1,'Expected the distinct staging Xcode target.');
 let project=pbx;
 if(!project.includes('CODE_SIGN_ENTITLEMENTS = App/Staging.entitlements;')){
  assert.doesNotMatch(project,/CODE_SIGN_ENTITLEMENTS\s*=/);
  project=project.replaceAll(marker,'CODE_SIGN_ENTITLEMENTS = App/Staging.entitlements;\n\t\t\t\t'+marker);
 }
 assert.equal(project.split('CODE_SIGN_ENTITLEMENTS = App/Staging.entitlements;').length-1,match);
 if(!project.includes('PrivacyInfo.xcprivacy')){
  const file='A13D8F0643C44F559F2B1488',item='9C3BD8ECA9E14C968FB9C5C6';
  const pairs=[
   ['/* Begin PBXBuildFile section */','\n\t\t'+item+' /* PrivacyInfo.xcprivacy in Resources */ = {isa = PBXBuildFile; fileRef = '+file+' /* PrivacyInfo.xcprivacy */; };'],
   ['/* Begin PBXFileReference section */','\n\t\t'+file+' /* PrivacyInfo.xcprivacy */ = {isa = PBXFileReference; lastKnownFileType = text.xml; path = PrivacyInfo.xcprivacy; sourceTree = "<group>"; };'],
   ['504EC3131FED79650016851F /* Info.plist */,','\n\t\t\t\t'+file+' /* PrivacyInfo.xcprivacy */,'],
   ['504EC30F1FED79650016851F /* Assets.xcassets in Resources */,','\n\t\t\t\t'+item+' /* PrivacyInfo.xcprivacy in Resources */,'],
  ];
  for(const [marker,insert] of pairs){assert.equal(project.split(marker).length,2);project=project.replace(marker,marker+insert);}
 }
 return project;
}
async function configure(platform,root=__dirname){
 assert.ok(['android','ios'].includes(platform),'Pass android or ios.');
 const config=JSON.parse(await fs.readFile(join(root,'capacitor.config.json'),'utf8'));
 const plan=JSON.parse(await fs.readFile(join(root,'staging-link-plan.json'),'utf8'));
 validatePlan(plan);
 assert.equal(config.appId,appId);
 assert.equal(config.webDir,'www');
 assert.equal(config.server.url,undefined);
 assert.equal(config.loggingBehavior,'none');
 assert.equal(config[platform].webContentsDebuggingEnabled,false);
 const base=platform==='android'?'android/app/src/main/assets':'ios/App/App';
 const bundled=JSON.parse(await fs.readFile(join(root,base,'capacitor.config.json'),'utf8'));
 assert.equal(bundled.appId,appId);
 assert.ok(bundled.server.allowNavigation.length===0&&!bundled.server.cleartext);
 const html=await fs.readFile(join(root,base,'public/index.html'),'utf8');
 assert.ok(html.includes('const mobileNativeGoogle=true;')&&html.includes("connect-src 'self' "+plan.backendOrigin+';'));
 const plugins=JSON.parse(await fs.readFile(join(root,platform==='android'?base+'/capacitor.plugins.json':base+'/capacitor.config.json'),'utf8'));
 const registration=JSON.stringify(plugins);
 for(const plugin of ['AppPlugin','BrowserPlugin','FilesystemPlugin','SharePlugin','LocalNotificationsPlugin'])assert.ok(registration.includes(plugin),'Missing '+platform+' '+plugin);
 if(platform==='android'){
  assert.match(plan.androidSHA256||'',/^(?:[0-9A-F]{2}:){31}[0-9A-F]{2}$/);
  const manifest=join(root,'android/app/src/main/AndroidManifest.xml');
  await fs.writeFile(manifest,patchAndroidManifest(await fs.readFile(manifest,'utf8'),plan));
 }else{
  const project=join(root,'ios/App/App.xcodeproj/project.pbxproj');
  const patched=patchAppleProject(await fs.readFile(project,'utf8'),plan);
  const entitlement=await fs.readFile(join(root,'link-association/native/iOS-App.entitlements'),'utf8');
  assert.ok(entitlement.includes('<string>applinks:'+plan.host+'</string>'));
  await fs.writeFile(join(root,'ios/App/App/Staging.entitlements'),entitlement);
  const plist=join(root,'ios/App/App/Info.plist');
  let xml=await fs.readFile(plist,'utf8');
  assert.doesNotMatch(xml,/<key>CFBundleURLTypes<\/key>/,'Staging accepts no custom URL scheme.');
  if(!xml.includes('NSCameraUsageDescription')){
   const marker='</dict>\n</plist>';
   assert.equal(xml.split(marker).length,2);
   xml=xml.replace(marker,'  <key>NSCameraUsageDescription</key>\n  <string>Fotografiranje prilog za izbrani projekt.</string>\n'+marker);
  }
  await fs.writeFile(plist,xml);
  await fs.copyFile(join(root,'PrivacyInfo.xcprivacy'),join(root,'ios/App/App/PrivacyInfo.xcprivacy'));

  await fs.writeFile(project,patched);
 }
 console.log('Verified '+platform+' staging app identity, plugins and exact test callback configuration.');
}
if(require.main===module)configure(process.argv[2]).catch(error=>{console.error(error.message);process.exitCode=1;});
module.exports={configure,patchAndroidManifest,patchAppleProject};
