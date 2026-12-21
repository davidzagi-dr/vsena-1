const test=require('node:test');
const assert=require('node:assert/strict');
const {generateKeyPairSync,sign,createHash}=require('node:crypto');
const {mkdtemp,readFile,writeFile,rm,readdir,chmod}=require('node:fs/promises');
const {join}=require('node:path');
const {tmpdir}=require('node:os');
const {updatePolicy,checkUpdate,stageInstaller,prepareAvailableUpdate,updateBuildConfig,createUpdateMonitor}=require('./desktop-update-verifier.cjs');

const {publicKey,privateKey}=generateKeyPairSync('ed25519');
const fixed=Date.UTC(2026,11,8,12),origin='https://updates.example.invalid';
const bytes=Buffer.from('fixture payload, not executable');
const sha256=createHash('sha256').update(bytes).digest('hex');
const cfg={origin,channel:'development',arch:'x64',version:'0.1.9',publicKeys:{fixture:publicKey},now:()=>fixed};
const m={schema:1,project:'si.zagorc.kamenzagi',channel:'development',arch:'x64',version:'0.1.10',
 issuedAt:fixed-60000,expires:fixed+86400000,path:'/dist/development/kamenZAGI-Setup-0.1.10-x64.exe',size:bytes.length,sha256};
function envelope(manifest=m,key=privateKey,keyId='fixture'){
 const payload=Buffer.from(JSON.stringify(manifest));
 return JSON.stringify({keyId,payload:payload.toString('base64url'),signature:sign(null,Buffer.concat([
  Buffer.from('kamenZAGI desktop update manifest v1\n'),payload,
 ]),key).toString('base64url')});
}
test('accepts a pinned Ed25519 signature, compares versions numerically and refuses downgrades',()=>{
 const policy=updatePolicy(cfg);
 const result=policy.read(envelope());
 assert.equal(result.version,'0.1.10');assert.equal(result.url,origin+m.path);assert.equal(result.size,bytes.length);
 assert.ok(Object.isFrozen(result));
 assert.equal(policy.read(envelope({...m,version:'0.1.8'})),null);
 assert.equal(policy.read(envelope({...m,version:cfg.version})),null);
 assert.equal(updatePolicy({...cfg,version:'1.0.0'}).read(envelope()),null);
 assert.throws(()=>policy.read(envelope({...m,version:'0.1.999-beta'})),/različica/);
});
test('rejects untrusted, altered, expired, wrong channel or wrong architecture manifests',()=>{
 const policy=updatePolicy(cfg);
 const replacement=generateKeyPairSync('ed25519');
 assert.throws(()=>policy.read(envelope(m,replacement.privateKey)),/podpis/i);
 assert.throws(()=>policy.read(envelope(m,privateKey,'unknown')),/podpis/i);
 const altered=JSON.parse(envelope());
 altered.payload=Buffer.from(JSON.stringify({...m,sha256:'f'.repeat(64)})).toString('base64url');
 assert.throws(()=>policy.read(JSON.stringify(altered)),/podpis/i);
 for(const data of [
  {...m,channel:'stable'},{...m,arch:'arm64'},{...m,issuedAt:fixed+3600000},{...m,expires:fixed},
  {...m,expires:fixed+20*86400000},{...m,path:'https://example.invalid/update.exe'},{...m,sha256:'bad'},
  {...m,path:'/dist/development/../stable/update.exe'},{...m,size:400*1024*1024},{...m,field:'extra'},
 ])assert.throws(()=>policy.read(envelope(data)));
 assert.throws(()=>updatePolicy({...cfg,origin:'http://updates.example.invalid'}));
 assert.throws(()=>updatePolicy({...cfg,publicKeys:{}}));
});
test('manifest fetch refuses redirects and bounded oversized bodies without contacting a live server', async()=>{
 const policy=updatePolicy(cfg);
 const fetched=await checkUpdate(policy,async(url,opts)=>{
  assert.equal(url,origin+'/dist/development/x64.manifest.json');
  assert.equal(opts.redirect,'error');
  return new Response(envelope());
 });
 assert.equal(fetched.url,origin+m.path);
 await assert.rejects(checkUpdate(policy,async()=>Response.redirect('https://example.invalid/',302)));
 await assert.rejects(checkUpdate(policy,async()=>new Response('x'.repeat(1024*40))),/prevelik/);
});
test('stage and reverify the exact signed bytes, clean partial or wrong downloads, never run them',async t=>{
 const root=await mkdtemp(join(tmpdir(),'fixture-updates-'));
 t.after(()=>rm(root,{recursive:true,force:true}));
 const installer=updatePolicy(cfg).read(envelope());
 const opts={tempRoot:root,now:cfg.now};
 const staged=await stageInstaller(installer,{...opts,fetch:async(url,req)=>{
  assert.equal(url,origin+m.path);assert.equal(req.redirect,'error');
  return new Response(bytes);
 }});
 assert.deepEqual(await readFile(staged.file),bytes);
 await staged.reverify();
 await chmod(staged.file,0o600);await writeFile(staged.file,Buffer.alloc(bytes.length,0));
 await assert.rejects(staged.reverify(),/podpis/);
 await staged.cleanup();
 for(const wrong of [Buffer.alloc(1),Buffer.alloc(bytes.length,0),Buffer.alloc(bytes.length+1,0)]){
  await assert.rejects(stageInstaller(installer,{...opts,fetch:async()=>new Response(wrong)}));
  assert.deepEqual(await readdir(root),[]);
 }
 await assert.rejects(stageInstaller({...installer},{...opts,fetch:async()=>{throw Error('must not fetch');}}),/preverjena/);
 await assert.rejects(stageInstaller(installer,{...opts,now:()=>m.expires,fetch:async()=>{throw Error('must not fetch');}}),/potekla/);
});

test('complete preparation downloads only newer signed packages, pins the publisher and removes rejected bytes',async t=>{
 const root=await mkdtemp(join(tmpdir(),'fixture-prepared-'));
 t.after(()=>rm(root,{recursive:true,force:true}));
 const policy=updatePolicy(cfg),calls=[];
 const fetch=async url=>{
  calls.push(url);
  return new Response(url===policy.manifestUrl?envelope():bytes);
 };
 const opts={fetch,tempRoot:root,now:cfg.now,publisherPins:['synthetic-pin']};
 await assert.rejects(prepareAvailableUpdate(policy,{...opts,checkWindows:async()=>{throw Error('wrong publisher');}}),/publisher/);
 assert.deepEqual(await readdir(root),[]);
 const staged=await prepareAvailableUpdate(policy,{...opts,checkWindows:async(file,pins)=>{
  assert.deepEqual(pins,['synthetic-pin']);assert.deepEqual(await readFile(file),bytes);
 }});
 assert.equal(staged.version,m.version);
 await staged.cleanup();
 assert.deepEqual(await readdir(root),[]);
 const noUpdate=await prepareAvailableUpdate(policy,{...opts,fetch:async url=>{
  assert.equal(url,policy.manifestUrl);
  return new Response(envelope({...m,version:cfg.version}));
 },checkWindows:async()=>{throw Error('must not inspect');}});
 assert.equal(noUpdate,null);
 assert.equal(calls.length,4);
});

test('development update config is opt-in and accepts only public pinned keys',()=>{
 const raw=JSON.stringify({origin,publicKeys:{fixture:publicKey.export({type:'spki',format:'pem'})},publisherPins:['a'.repeat(64)]});
 assert.equal(updateBuildConfig(null,{isolated:false}),null);
 assert.throws(()=>updateBuildConfig(raw,{isolated:false,version:cfg.version,arch:'x64'}),/ločen/);
 const build=updateBuildConfig(raw,{isolated:true,version:cfg.version,arch:'x64'});
 assert.equal(build.policy.manifestUrl,origin+'/dist/development/x64.manifest.json');
 assert.throws(()=>updateBuildConfig(raw.replace('BEGIN PUBLIC KEY','BEGIN PRIVATE KEY'),{isolated:true,version:cfg.version,arch:'x64'}));
});
test('automatic polling is single-flight, skips repeat downloads and cleans its staged package',async t=>{
 const root=await mkdtemp(join(tmpdir(),'fixture-monitor-'));
 t.after(()=>rm(root,{recursive:true,force:true}));
 const policy=updatePolicy(cfg);let checks=0,downloads=0,none=false;
 const monitor=createUpdateMonitor(policy,{tempRoot:root,now:cfg.now,publisherPins:['synthetic'],checkWindows:async()=>{},
  fetch:async url=>{
   if(url===policy.manifestUrl){checks++;return new Response(envelope(none?{...m,version:cfg.version}:m));}
   downloads++;return new Response(bytes);
  }});
 const first=await Promise.all([monitor.poll(),monitor.poll()]);
 assert.deepEqual(first,[{version:m.version,newlyPrepared:true},{version:m.version,newlyPrepared:true}]);
 assert.deepEqual(await monitor.poll(),{version:m.version,newlyPrepared:false});
 assert.deepEqual([checks,downloads],[2,1]);
 assert.equal((await readdir(root)).length,1);
 none=true;assert.equal(await monitor.poll(),null);assert.deepEqual(await readdir(root),[]);
 none=false;await monitor.poll();await monitor.close();assert.deepEqual(await readdir(root),[]);
 assert.equal(await monitor.poll(),null);
});

test('closing monitor aborts an in-flight download and prevents new requests',async()=>{
 const policy=updatePolicy(cfg);let requests=0;
 const monitor=createUpdateMonitor(policy,{fetch:async(url,{signal})=>{
  requests++;
  return new Promise((_,reject)=>{signal.addEventListener('abort',()=>reject(signal.reason),{once:true});});
 }});
 const first=monitor.poll();
 await monitor.close();
 await assert.rejects(first);
 assert.equal(await monitor.poll(),null);
 assert.equal(requests,1);
});

test('signed download to simulated NSIS, locked profile, retry, single handoff and recovery',async t=>{
 const {createUpdateInstaller,updateJournal}=require('./desktop-update-install.cjs');
 const root=await mkdtemp(join(tmpdir(),'kz-handoff-'));
 t.after(()=>rm(root,{recursive:true,force:true}));
 const policy=updatePolicy(cfg),journal=updateJournal(root);
 const monitor=createUpdateMonitor(policy,{tempRoot:root,now:cfg.now,checkWindows:async()=>{},
  fetch:async url=>new Response(url===policy.manifestUrl?envelope():bytes)});
 let unlocked=false,launches=0,file,checks=0;
 const options={version:cfg.version,journal,checkWindows:async()=>{checks++;},
  quiesce:async()=>({flush:async()=>unlocked,release:async()=>{}}),
  launchInstaller:async path=>{file=path;launches++;}};
 const installer=createUpdateInstaller(options);
 assert.equal(monitor.available(),null);await monitor.poll();
 const pick=monitor.available();
 await assert.rejects(monitor.install({...pick,sha256:'bad'},installer),/na voljo/);
 await assert.rejects(monitor.install(pick,installer),/trajno/);
 assert.equal(launches,0);unlocked=true;
 const started=monitor.install(pick,installer);
 await assert.rejects(monitor.install(pick,installer),/na voljo/);
 assert.equal(await monitor.poll(),null);
 assert.equal(await started,'awaiting-restart');
 await monitor.close();assert.deepEqual(await readFile(file),bytes);
 assert.equal(launches,1);assert.equal(checks,2);
 const next=createUpdateInstaller({...options,version:m.version});
 assert.equal(await next.recover({verifyReady:async()=>false}),'recovery-needed');
 assert.equal(await next.recover({verifyReady:async()=>true}),'updated');
});

test('interrupted installer is removed before automatic retry with a fresh manifest',async t=>{
 const root=await mkdtemp(join(tmpdir(),'fixture-retry-'));
 t.after(()=>rm(root,{recursive:true,force:true}));
 const policy=updatePolicy(cfg),waits=[];
 let checks=0,downloads=0;
 const monitor=createUpdateMonitor(policy,{now:cfg.now,tempRoot:root,checkWindows:async()=>{},
  retryWait:async ms=>{waits.push(ms);assert.deepEqual(await readdir(root),[]);},
  fetch:async url=>{
   if(url===policy.manifestUrl){checks++;return new Response(envelope());}
   if(++downloads===1)return new Response(new ReadableStream({
    start(c){c.enqueue(bytes.subarray(0,4));},
    pull(c){c.error(Object.assign(Error('reset'),{code:'ECONNRESET'}));}
   }));
   return new Response(bytes);
  }});
 const [first,second]=await Promise.all([monitor.poll(),monitor.poll()]);
 assert.equal(first.newlyPrepared,true);assert.deepEqual(first,second);
 assert.deepEqual([checks,downloads,waits],[2,2,[5000]]);
 await monitor.close();assert.deepEqual(await readdir(root),[]);
});

test('retry budget is bounded and server backoff or invalid content stops retries',async()=>{
 for(const [response,count] of [
  [()=>new Response(null,{status:503}),3],
  [()=>new Response(null,{status:503,headers:{'retry-after':'90'}}),1],
  [()=>new Response(null,{status:403}),1],
  [()=>new Response('invalid'),1]
 ]){
  let requests=0;const delays=[];
  const monitor=createUpdateMonitor(updatePolicy(cfg),{now:cfg.now,
   retryWait:async ms=>{delays.push(ms);},fetch:async()=>{requests++;return response();}});
  await assert.rejects(monitor.poll());
  assert.equal(requests,count);assert.deepEqual(delays,count===3?[5000,20000]:[]);
  assert.equal(monitor.available(),null);await monitor.close();
 }
});

test('shutdown cancels retry delay without another request',async()=>{
 let start,requests=0;
 const waiting=new Promise(resolve=>{start=resolve;});
 const monitor=createUpdateMonitor(updatePolicy(cfg),{
  fetch:async()=>{requests++;return new Response(null,{status:502});},
  retryWait:async(ms,signal)=>{start();await require('node:timers/promises').setTimeout(ms,null,{signal});}
 });
 const done=assert.rejects(monitor.poll(),{name:'AbortError'});
 await waiting;await monitor.close();await done;assert.equal(requests,1);
});

test('an expired selection cannot be offered or handed off',async()=>{
 let time=fixed;
 const policy=updatePolicy(cfg);
 const monitor=createUpdateMonitor(policy,{now:()=>time,checkWindows:async()=>{},
  fetch:async url=>new Response(url===policy.manifestUrl?envelope():bytes)});
 await monitor.poll();const pick=monitor.available();assert.ok(pick);
 time=m.expires;
 assert.equal(monitor.available(),null);
 await assert.rejects(monitor.install(pick,{apply:()=>assert.fail()}),/na voljo/);
 await monitor.close();
});

test('failed refresh invalidates the previously offered installer',async t=>{
 const root=await mkdtemp(join(tmpdir(),'fixture-invalidated-'));
 t.after(()=>rm(root,{recursive:true,force:true}));
 const policy=updatePolicy(cfg);let valid=true;
 const monitor=createUpdateMonitor(policy,{now:cfg.now,tempRoot:root,checkWindows:async()=>{},
  fetch:async url=>new Response(url===policy.manifestUrl?(valid?envelope():'invalid'):bytes)});
 await monitor.poll();const selected=monitor.available();assert.ok(selected);
 valid=false;await assert.rejects(monitor.poll());
 assert.equal(monitor.available(),null);assert.deepEqual(await readdir(root),[]);
 await assert.rejects(monitor.install(selected,{apply:()=>assert.fail()}),/na voljo/);
 await monitor.close();
});
