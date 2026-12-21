const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const {join,resolve}=require('node:path');
const {execFile}=require('node:child_process');
const {promisify}=require('node:util');
const exec=promisify(execFile);
const packageId='si.zagorc.kamenzagi.mobile.preview';
const fixture='ios-simulator-fixture.js';
const report='kz-ios-simulator-smoke.json';
const iosAssets=join(__dirname,'ios','App','App','public');
const sourceFlag='const mobileOfflinePreview=true;';
const isolation="connect-src 'self';";
const runnerEnv=()=>process.env.GITHUB_ACTIONS==='true'&&process.platform==='darwin';

function instrumentHtml(html){
 assert.ok(html.includes(sourceFlag)&&html.includes(isolation),'Expected the local-only mobile build');
 assert.doesNotMatch(html,/const mobileIntegrationPreview=true;|https:\/\/hxvwahlwcyztwzomfupy\.supabase\.co/);
 assert.ok(!html.includes(fixture),'Fixture already present');
 // Printing functions embed their own HTML documents. Touch only the outer
 // document's closing body tag, never a document literal inside a script.
 const footer=/<\/body>\s*<\/html>\s*$/i;
 assert.match(html,footer,'Missing outer document footer');
 return html.replace(footer,tail=>'<script defer src="./'+fixture+'"></script>'+tail);
}
async function instrument(){
 const htmlPath=join(iosAssets,'index.html');
 const html=instrumentHtml(await fs.readFile(htmlPath,'utf8'));
 const config=JSON.parse(await fs.readFile(join(iosAssets,'..','capacitor.config.json'),'utf8'));
 assert.equal(config.appId,packageId);
 assert.equal(config.server.url,undefined);
 await fs.copyFile(join(__dirname,fixture),join(iosAssets,fixture));
 await fs.writeFile(htmlPath,html);
 console.log('Prepared simulator-only offline fixture for the local iOS bundle.');
}
async function sim(...args){
 const {stdout}=await exec('xcrun',['simctl',...args],{timeout:170000,maxBuffer:2*1024*1024});
 return stdout.trim();
}
function chooseDevice(data){
 const entries=Object.entries(data.devices||{}).filter(([id])=>/^com\.apple\.CoreSimulator\.SimRuntime\.iOS-[\d-]+$/.test(id));
 const candidates=entries.flatMap(([id,devices])=>{
  const version=id.split('.').at(-1).slice(4).split('-').map(Number);
  return devices.filter(x=>x.isAvailable&&/^iPhone /.test(x.name)&&/^[A-Fa-f0-9-]{36}$/.test(x.udid))
   .map(device=>({version,device}));
 });
 candidates.sort((a,b)=>{
  for(let i=0;i<Math.max(a.version.length,b.version.length);i++){
   const difference=(b.version[i]||0)-(a.version[i]||0);
   if(difference!==0)return difference;
  }
  return (b.device.state==='Booted')-(a.device.state==='Booted');
 });
 return candidates[0]?.device;
}
// A slow simulator can time out in simctl even after starting the WebView.
// Never replay a completed phase or retry a failure reported by the app.
async function launchPhase(udid,phase,target,run=sim,stat=fs.stat){
 console.log('Launching simulator phase '+phase);
 try{await run('launch',udid,packageId);}
 catch(error){
  if(!error.killed&&!/timed? out|timeout|service unavailable/i.test(error.stderr||error.message))throw error;
  const reported=async()=>stat(target).then(()=>true,e=>{if(e.code==='ENOENT')return false;throw e;});
  if(await reported())return;
  console.warn('Simulator not ready for '+phase+'. Waiting for boot before one retry.');
  await run('bootstatus',udid,'-b');
  if(!await reported())await run('launch',udid,packageId);
 }
}
async function verify(app){
 const file=resolve(app);
 const resources=join(file,'public');
 assert.ok(file.endsWith('/App.app'),'Expected the unsigned simulator app');
 assert.ok((await fs.readFile(join(resources,'index.html'),'utf8')).includes(fixture));
 const device=chooseDevice(JSON.parse(await sim('list','devices','available','-j')));
 assert.ok(device,'The runner does not offer a bootable iPhone simulator');
 const {udid}=device;
 if(device.state!=='Booted')await sim('boot',udid);
 await sim('bootstatus',udid,'-b');
 try{
  // Runner-owned simulator only. Remove any synthetic app from an earlier attempt.
  await sim('uninstall',udid,packageId).catch(()=>{});
  await sim('install',udid,file);
  const sandbox=await sim('get_app_container',udid,packageId,'data');
  assert.match(sandbox,/\/Containers\/Data\/Application\/[a-f0-9-]{36}$/i);
  const target=join(sandbox,'Library','Caches',report);
  async function waitForReport(phase){
   for(const deadline=Date.now()+100000;Date.now()<deadline;){
    let result;
    try{result=JSON.parse(await fs.readFile(target,'utf8'));}
    catch(error){if(error.code!=='ENOENT'&&!(error instanceof SyntaxError))throw error;}
    if(result?.phase==='failed')throw Error('iOS fixture '+result.stage+': '+result.message);
    if(result?.phase===phase)return result;
    await new Promise(resolve=>setTimeout(resolve,300));
   }
   throw Error('Timed out waiting for '+phase+' report in the iOS app cache');
  }
  await launchPhase(udid,'saved',target);
  assert.deepEqual(await waitForReport('saved'),{phase:'saved',native:true,network:'local-only',plaintextEntries:0});
  await sim('terminate',udid,packageId);
  await fs.unlink(target);
  await launchPhase(udid,'restored',target);
  const restored=await waitForReport('restored');
  assert.deepEqual(restored,{phase:'restored',native:true,network:'local-only',plaintextEntries:0,photoBytes:68,pdfReady:true});
  console.log('PASS: iPhone simulator installed the native app, unlocked locally, restored the project and exact photo after terminate/relaunch, and prepared an offline PDF.');
 }finally{await sim('uninstall',udid,packageId).catch(()=>{});}
}
async function main(){
 if(!runnerEnv())throw Error('This harness is restricted to the isolated macOS CI runner.');
 if(process.argv.length===3&&process.argv[2]==='--instrument')return instrument();
 if(process.argv.length===3)return verify(process.argv[2]);
 throw Error('Pass --instrument or the simulator App.app path.');
}
if(require.main===module)main().catch(error=>{console.error(error.message);process.exitCode=1;});
module.exports={chooseDevice,instrumentHtml,launchPhase};
