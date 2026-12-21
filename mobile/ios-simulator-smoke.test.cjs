const assert=require('node:assert/strict');
const {test}=require('node:test');
const {spawnSync}=require('node:child_process');
const {join}=require('node:path');
const {chooseDevice}=require('./ios-simulator-smoke.cjs');
const id=n=>'AB000000-0000-0000-0000-00000000000'+n;
const phone=(n,state='Shutdown',isAvailable=true)=>({name:'iPhone test',udid:id(n),state,isAvailable});
test('iOS fixture chooses newest available iPhone and prefers an already booted one on that runtime',()=>{
 const devices={
  'com.apple.CoreSimulator.SimRuntime.iOS-18-9':[phone(0,'Booted')],
  'com.apple.CoreSimulator.SimRuntime.iOS-18-10':[phone(1),phone(2,'Booted')],
  'com.apple.CoreSimulator.SimRuntime.iOS-26-0':[phone(3,'Shutdown',false),{...phone(8),name:'iPad synthetic'}],
  'com.apple.CoreSimulator.SimRuntime.tvOS-27-0':[phone(4,'Booted')],
 };
 assert.equal(chooseDevice({devices}).udid,id(2));
 assert.equal(chooseDevice({}),undefined);
});
test('simulator instrumentation cannot run outside isolated macOS CI',()=>{
 const run=spawnSync(process.execPath,[join(__dirname,'ios-simulator-smoke.cjs'),'--instrument'],
  {env:{...process.env,GITHUB_ACTIONS:'false'},encoding:'utf8'});
 assert.equal(run.status,1);
 assert.match(run.stderr,/restricted to the isolated macOS CI runner/);
});
test('simulator probe is attached just once after all embedded print templates',()=>{
 const {instrumentHtml}=require('./ios-simulator-smoke.cjs');
 const start=`<!doctype html><html><head><meta content="connect-src 'self';"></head><body>
 <script>const mobileOfflinePreview=true;const offering='<head></head><body></body></html>';</script>`;
 const footer='</body></html>\n';
 const original=start+footer;
 const modified=instrumentHtml(original);
 assert.equal(modified,start+'<script defer src="./ios-simulator-fixture.js"></script>'+footer);
 assert.throws(()=>instrumentHtml(modified),/already present/);
 assert.throws(()=>instrumentHtml(start),/Missing outer document footer/);
 assert.throws(()=>instrumentHtml(original.replace('const mobileOfflinePreview=true;','const mobileOfflinePreview=false;')),/local-only/);
 assert.throws(()=>instrumentHtml(original.replace('<script>','<script>const mobileIntegrationPreview=true;')));
});
test('a timed-out simulator launch retries once only when the app has not reported',async()=>{
 const {launchPhase}=require('./ios-simulator-smoke.cjs');
 const missing=async()=>{throw Object.assign(Error('no report'),{code:'ENOENT'});};
 const calls=[];
 const run=async op=>{
  calls.push(op);
  if(calls.length===1)throw Object.assign(Error('timeout'),{killed:true});
 };
 await launchPhase('test','saved','report',run,missing);
 assert.deepEqual(calls,['launch','bootstatus','launch']);
 calls.length=0;
 await launchPhase('test','restored','report',run,async()=>({}));
 assert.deepEqual(calls,['launch']);
 await assert.rejects(launchPhase('test','saved','report',async()=>{throw Error('invalid app');},missing),/invalid app/);
});
