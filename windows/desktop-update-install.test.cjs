const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const {updateJournal,createUpdateInstaller}=require('./desktop-update-install.cjs');

async function fixture(t){
 const profile=await fs.mkdtemp(path.join(os.tmpdir(),'kz-install-'));
 t.after(()=>fs.rm(profile,{recursive:true,force:true}));
 const vault=path.join(profile,'encrypted-profile');
 const bytes=Buffer.from('synthetic sealed offline records');
 await fs.writeFile(vault,bytes);
 const calls=[];
 const journal=updateJournal(profile);
 const fake={file:'synthetic.exe',version:'0.2.0',async reverify(){calls.push('reverify');}};
 const configure=(o)=>createUpdateInstaller({
  version:'0.1.0',journal,publisherPins:['synthetic-pin'],isStaged:()=>true,
  async checkWindows(){calls.push('authenticode');},
  async quiesce(){calls.push('freeze');return {async flush(){calls.push('flush');return true;},async release(){calls.push('unfreeze');}};},
  async launchInstaller(){calls.push('launch');},...o,
 });
 return {fake,configure,journal,calls,vault,bytes};
}
test('only launches with an exclusive durable flush and distinguishes launch from healthy restart',async t=>{
 const f=await fixture(t);
 assert.equal(await f.configure().apply(f.fake),'awaiting-restart');
 assert.deepEqual(f.calls,['reverify','authenticode','freeze','flush','reverify','reverify','flush','launch']);
 assert.equal((await f.journal.read()).phase,'launching');
 assert.equal(await f.configure().recover({verifyReady:()=>{throw Error('must not inspect old version');}}),'old-version-retained');
 assert.equal(await f.configure({version:'0.2.0'}).recover({verifyReady:()=>false}),'recovery-needed');
 assert.equal(await f.configure({version:'0.2.0'}).recover({verifyReady:()=>true}),'updated');
 assert.equal((await f.journal.read()).phase,'healthy');
 assert.deepEqual(await fs.readFile(f.vault),f.bytes);
});
test('refuses bad publisher, pending write failures and corrupted staged files without launching',async t=>{
 const f=await fixture(t);
 await assert.rejects(f.configure({checkWindows:async()=>{throw Error('wrong publisher');}}).apply(f.fake),/publisher/);
 assert.equal(f.calls.includes('freeze'),false);
 await assert.rejects(f.configure({quiesce:async()=>({flush:async()=>false,release:async()=>f.calls.push('unfreeze')})}).apply(f.fake),/trajno/);
 assert.equal(f.calls.at(-1),'unfreeze');
 let count=0;
 await assert.rejects(f.configure().apply({...f.fake,async reverify(){if(++count===2)throw Error('modified after freeze');}}),/modified/);
 assert.equal(f.calls.includes('launch'),false);assert.equal(await f.journal.read(),null);
});
test('launch failure leaves a recovery record and releases the editor without touching the old profile',async t=>{
 const f=await fixture(t);
 await assert.rejects(f.configure({async launchInstaller(){throw Error('rejected by OS');}}).apply(f.fake),/rejected by OS/);
 assert.equal(f.calls.at(-1),'unfreeze');
 assert.equal(await f.configure().recover({verifyReady:()=>true}),'old-version-retained');
 assert.equal((await f.journal.read()).phase,'launching');
 assert.deepEqual(await fs.readFile(f.vault),f.bytes);
 await assert.rejects(f.configure().apply(f.fake),/prejšnjo namestitev/);
});

test('launch coordinator rejects forged staged results and will not downgrade',async t=>{
 const f=await fixture(t);
 await assert.rejects(f.configure({isStaged:undefined}).apply(f.fake),/preverjene/);
 await assert.rejects(f.configure({version:'0.3.0'}).apply(f.fake),/preverjene/);
 assert.deepEqual(f.calls,[]);
});

test('NSIS handoff waits for spawn, keeps target with spaces and never calls a shell',async()=>{
 const {launchWindowsUpdate}=require('./desktop-update-install.cjs');
 const {EventEmitter}=require('node:events');
 const child=new EventEmitter();let detached=false;
 child.unref=()=>{detached=true;};
 const file='C:/temp/check/update.exe';
 const opts={platform:'win32',exe:'C:/Program Files/kamenZAGI/app.exe',spawn:(input,args,options)=>{
  assert.equal(input,file);assert.deepEqual(args,['/S','/D=C:/Program Files/kamenZAGI']);
  assert.equal(options.shell,false);assert.equal(options.windowsVerbatimArguments,true);return child;
 }};
 const launch=launchWindowsUpdate(file,opts);
 assert.equal(detached,false);child.emit('spawn');await launch;assert.ok(detached);
 await assert.rejects(launchWindowsUpdate('bad.exe',opts),{beforeSpawn:true});
 await assert.rejects(launchWindowsUpdate(file,{...opts,spawn(){throw Error('blocked');}}),{beforeSpawn:true});
});

test('confirmed pre-spawn rejection unfreezes the editor and permits retry',async t=>{
 const f=await fixture(t);
 const installer=f.configure({launchInstaller:async()=>{throw Object.assign(Error('blocked'),{beforeSpawn:true});}});
 await assert.rejects(installer.apply(f.fake),/blocked/);
 assert.equal((await f.journal.read()).phase,'prepared');
 assert.equal(f.calls.at(-1),'unfreeze');
 assert.equal(await f.configure().apply(f.fake),'awaiting-restart');
});

test('navigation during the final verification cancels handoff before launching',async t=>{
 const f=await fixture(t);let current=true;
 const installer=f.configure({quiesce:async()=>({current:()=>current,flush:async()=>true,release:async()=>f.calls.push('release')})});
 let count=0;
 await assert.rejects(installer.apply({...f.fake,reverify:async()=>{if(++count===3)current=false;}}),/zamenjano/);
 assert.equal(f.calls.includes('launch'),false);
 assert.equal((await f.journal.read()).phase,'prepared');
 assert.equal(f.calls.at(-1),'release');
});

test('retained version can retry only after explicit acknowledgement and profile check',async t=>{
 const f=await fixture(t),old=f.configure();
 await old.apply(f.fake);
 const restart=f.configure();
 for(const [confirm,ready] of [[false,true],[true,false]]){
  assert.equal(await restart.acknowledgeRetained({confirm:()=>confirm,verifyReady:()=>ready}),false);
  assert.equal((await f.journal.read()).phase,'launching');
 }
 assert.equal(await restart.acknowledgeRetained({confirm:()=>true,verifyReady:()=>true}),true);
 assert.equal((await f.journal.read()).phase,'prepared');
 assert.equal(await restart.apply(f.fake),'awaiting-restart');
});

test('late editor change prevents launch, returns journal to prepared and unlocks',async t=>{
 const f=await fixture(t);let checks=0;
 const installer=f.configure({quiesce:async()=>({
  flush:async()=>++checks===1,release:async()=>f.calls.push('unfreeze')
 })});
 await assert.rejects(installer.apply(f.fake),/urejevalnika/);
 assert.equal(checks,2);assert.equal(f.calls.includes('launch'),false);
 assert.equal(f.calls.at(-1),'unfreeze');
 assert.equal((await f.journal.read()).phase,'prepared');
 assert.deepEqual(await fs.readFile(f.vault),f.bytes);
});
