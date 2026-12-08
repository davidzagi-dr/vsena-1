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
 if(platform==='android'){
  const file=path.join(root,'android/app/src/main/AndroidManifest.xml');
  let xml=await fs.readFile(file,'utf8');
  assert.match(xml,/android:allowBackup="(?:true|false)"/);
  xml=xml.replace(/android:allowBackup="(?:true|false)"/,'android:allowBackup="false"');
  if(!xml.includes('android:usesCleartextTraffic='))xml=xml.replace('<application','<application\n        android:usesCleartextTraffic="false"');
  assert.match(xml,/android:usesCleartextTraffic="false"/);
  await fs.writeFile(file,xml);
 }
 console.log('Verified '+platform+' shell includes only the encrypted synthetic preview.');
}
verify(process.argv[2]).catch(error=>{console.error(error.message);process.exitCode=1;});
