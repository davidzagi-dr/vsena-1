const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const root=__dirname;

async function verify(platform){
 if(!['android','ios'].includes(platform))throw Error('Use android or ios.');
 const base=platform==='android'?'android/app/src/main/assets':'ios/App/App';
 const config=JSON.parse(await fs.readFile(path.join(root,base,'capacitor.config.json'),'utf8'));
 assert.equal(config.appId,'si.zagorc.kamenzagi.mobile.preview');
 assert.equal(config.webDir,'www');
 assert.equal(config.server.url,undefined);
 assert.ok(config.server.allowNavigation.length===0&&!config.server.cleartext);
 const html=await fs.readFile(path.join(root,base,'public/index.html'),'utf8');
 assert.match(html,/const mobileOfflinePreview=true;/);
 assert.match(html,/connect-src 'self';/);
 assert.doesNotMatch(html,/https:\/\/hxvwahlwcyztwzomfupy\.supabase\.co/);
 assert.match(html,/mobile-reminder-ui\.mjs/);
 for(const name of ['mobile-reminders.mjs','mobile-reminder-ui.mjs'])await fs.access(path.join(root,base,'public',name));
 if(platform==='android'){
  const plugins=JSON.parse(await fs.readFile(path.join(root,base,'capacitor.plugins.json'),'utf8'));
  assert.ok(plugins.some(p=>p.pkg==='@capacitor/local-notifications'&&p.classpath.endsWith('.LocalNotificationsPlugin')));
  if(process.env.GITHUB_ACTIONS==='true'&&process.env.GITHUB_WORKFLOW==='Isolated mobile preview'){
   const version=Number(process.env.GITHUB_RUN_NUMBER);
   assert.ok(Number.isInteger(version)&&version>=1&&version<=2100000000,'Invalid phone build number');
   const gradle=path.join(root,'android/app/build.gradle');
   const source=await fs.readFile(gradle,'utf8');
   assert.equal((source.match(/^\s*versionCode \d+$/gm)||[]).length,1,'Expected one Android versionCode');
   await fs.writeFile(gradle,source.replace(/^(\s*versionCode )\d+$/m,(_,prefix)=>prefix+version));
  }
  assert.equal(config.android.webContentsDebuggingEnabled,false);
  // Only the emulator's debug variant exposes the WebView test interface.
  const debugAssets=path.join(root,'android/app/src/debug/assets');
  await fs.mkdir(debugAssets,{recursive:true});
  await fs.writeFile(path.join(debugAssets,'capacitor.config.json'),JSON.stringify({
   ...config,android:{...config.android,webContentsDebuggingEnabled:true}
  }));
  const file=path.join(root,'android/app/src/main/AndroidManifest.xml');
  let xml=await fs.readFile(file,'utf8');
  assert.match(xml,/android:allowBackup="(?:true|false)"/);
  xml=xml.replace(/android:allowBackup="(?:true|false)"/,'android:allowBackup="false"');
  if(!xml.includes('android:usesCleartextTraffic='))xml=xml.replace('<application','<application\n        android:usesCleartextTraffic="false"');
  assert.match(xml,/android:usesCleartextTraffic="false"/);
  await fs.writeFile(file,xml);
 }else{
  assert.ok(config.packageClassList.includes('LocalNotificationsPlugin'));
  const plist=path.join(root,'ios/App/App/Info.plist');
  let xml=await fs.readFile(plist,'utf8');
  if(!xml.includes('NSCameraUsageDescription')){
   const marker='</dict>\n</plist>';
   assert.ok(xml.includes(marker));
   xml=xml.replace(marker,'  <key>NSCameraUsageDescription</key>\n  <string>Fotografiranje prilog za izbrani projekt.</string>\n'+marker);
  }
  await fs.writeFile(plist,xml);
  await fs.copyFile(path.join(root,'PrivacyInfo.xcprivacy'),path.join(root,'ios/App/App/PrivacyInfo.xcprivacy'));
  const project=path.join(root,'ios/App/App.xcodeproj/project.pbxproj');
  let pbx=await fs.readFile(project,'utf8');
  if(!pbx.includes('PrivacyInfo.xcprivacy')){
   const file='A13D8F0643C44F559F2B1488',item='9C3BD8ECA9E14C968FB9C5C6';
   const pairs=[
    ['/* Begin PBXBuildFile section */','\n\t\t'+item+' /* PrivacyInfo.xcprivacy in Resources */ = {isa = PBXBuildFile; fileRef = '+file+' /* PrivacyInfo.xcprivacy */; };'],
    ['/* Begin PBXFileReference section */','\n\t\t'+file+' /* PrivacyInfo.xcprivacy */ = {isa = PBXFileReference; lastKnownFileType = text.xml; path = PrivacyInfo.xcprivacy; sourceTree = "<group>"; };'],
    ['504EC3131FED79650016851F /* Info.plist */,','\n\t\t\t\t'+file+' /* PrivacyInfo.xcprivacy */,'],
    ['504EC30F1FED79650016851F /* Assets.xcassets in Resources */,','\n\t\t\t\t'+item+' /* PrivacyInfo.xcprivacy in Resources */,'],
   ];
   for(const [marker,insert] of pairs){assert.equal(pbx.split(marker).length,2);pbx=pbx.replace(marker,marker+insert);}
  }
  await fs.writeFile(project,pbx);
 }
 console.log('Verified '+platform+' shell includes only the encrypted synthetic preview.');
}
verify(process.argv[2]).catch(error=>{console.error(error.message);process.exitCode=1;});
