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
 assert.deepEqual(f.calls,['reverify','authenticode','freeze','flush','reverify','launch']);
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
