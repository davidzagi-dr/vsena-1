import assert from 'node:assert/strict';
import {cp,mkdir,readFile,writeFile} from 'node:fs/promises';
import {resolve,dirname,join} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {makeStagingLinkPlan,generateAssociationFiles} from './staging-link-plan.mjs';
import {parseStagingEmails} from './native-capacitor-google.mjs';

const root=dirname(fileURLToPath(import.meta.url));
export async function prepareStagingNative({destination,env=process.env,assets=join(root,'www-native-google')}){
 assert.ok(typeof destination==='string'&&destination,'Pass a new destination directory.');
 const out=resolve(destination),plan=makeStagingLinkPlan(env);
 const expected={nativeGoogleStaging:true,callbackOrigin:plan.origin,emails:parseStagingEmails(env.KAMENZAGI_MOBILE_TEST_EMAILS)};
 const source=await readFile(join(assets,'mobile-native-google-config.mjs'),'utf8');
 const raw=source.match(/^export default (\{[^\r\n]+\});\s*$/);
 assert.ok(raw,'Rebuild the staging assets first.');
 assert.deepEqual(JSON.parse(raw[1]),expected,'Assets were built for another isolated identity.');
 const html=await readFile(join(assets,'index.html'),'utf8');
 assert.ok(html.includes('const mobileNativeGoogle=true;')&&html.includes("connect-src 'self' "+plan.backendOrigin+';'));
 assert.ok(!html.includes('hxvwahlwcyztwzomfupy'));
 const config=JSON.parse(await readFile(join(root,'capacitor.config.json'),'utf8'));
 config.appId=plan.appId;
 config.appName='kamenZAGI TEST Google';
 config.webDir='www';
 config.loggingBehavior='none';
 config.android={webContentsDebuggingEnabled:false};
 config.ios={webContentsDebuggingEnabled:false};
 assert.equal(config.server.url,undefined);
 assert.ok(config.server.allowNavigation.length===0&&!config.server.cleartext);
 // Never overwrite an existing workspace. No package is installed or published here.
 await mkdir(out);
 await cp(assets,join(out,'www'),{recursive:true,errorOnExist:true,force:false});
 for(const name of ['package.json','package-lock.json'])await cp(join(root,'staging',name),join(out,name));
 for(const name of ['configure-staged-native.cjs','PrivacyInfo.xcprivacy'])await cp(join(root,name),join(out,name));
 await writeFile(join(out,'capacitor.config.json'),JSON.stringify(config,null,2)+'\n',{flag:'wx'});
 await writeFile(join(out,'staging-link-plan.json'),JSON.stringify(plan,null,2)+'\n',{flag:'wx'});
 const association=join(out,'link-association');
 for(const [name,content] of Object.entries(generateAssociationFiles(plan))){
  const target=join(association,name);
  await mkdir(dirname(target),{recursive:true});
  await writeFile(target,content,{flag:'wx'});
 }
 return out;
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
 if(process.argv.length!==3){console.error('Pass a new destination directory.');process.exitCode=1;}
 else prepareStagingNative({destination:process.argv[2]})
  .then(()=>console.log('Prepared a separate local native staging workspace. No service was contacted.'))
  .catch(error=>{console.error(error.message);process.exitCode=1;});
}
