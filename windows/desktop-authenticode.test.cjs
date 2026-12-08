const assert=require('node:assert/strict');
const test=require('node:test');
const fs=require('node:fs/promises');
const path=require('node:path');
const os=require('node:os');
const {inspectAuthenticode,assertAuthenticode}=require('./desktop-authenticode.cjs');

const pin='ba'.repeat(32);
test('requires a valid OS signature and an exact SHA-256 publisher certificate pin',async()=>{
 const good={status:'Valid',certificateSha256:pin};
 await assertAuthenticode('fixture.exe',[pin],async()=>good);
 for(const result of [
  {...good,status:'NotTrusted'},{...good,status:'HashMismatch'},{...good,certificateSha256:'aa'.repeat(32)},
  {status:'NotSigned',certificateSha256:null},
 ])await assert.rejects(assertAuthenticode('fixture.exe',[pin],async()=>result),/ni zaupanja/);
 await assert.rejects(assertAuthenticode('fixture.exe',[],async()=>{throw Error('Must not inspect');}),/ni nastavljen/);
});
test('passes the target as data to a fixed script, not a command, and fails closed on other platforms',async()=>{
 const target=String.raw`C:\Program Files\Namestitev [test] 'sample'.exe`;
 const observed=await inspectAuthenticode(target,{platform:'win32',systemRoot:String.raw`C:\Windows`,run:async(exe,args,opt)=>{
  assert.equal(exe,String.raw`C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe`);
  assert.equal(opt.shell,false);
  assert.equal(opt.env.KAMENZAGI_AUTHENTICODE_FILE,target);
  const command=Buffer.from(args.at(-1),'base64').toString('utf16le');
  assert.match(command,/-LiteralPath \$env:KAMENZAGI_AUTHENTICODE_FILE/);
  assert.ok(!command.includes(target));
  return {stdout:JSON.stringify({status:'NotSigned',certificateSha256:null})};
 }});
 assert.equal(observed.status,'NotSigned');
 await assert.rejects(inspectAuthenticode(target,{platform:'linux'}),/Windows/);
});
test('actual Windows inspector refuses an unsigned fixture with a literal path', {skip:process.platform!=='win32'}, async t=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'kz-authenticode-'));
 t.after(()=>fs.rm(root,{recursive:true,force:true}));
 const file=path.join(root,"unsigned [fixture] 'safe'.exe");
 await fs.writeFile(file,'synthetic unsigned bytes');
 const info=await inspectAuthenticode(file);
 assert.notEqual(info.status,'Valid');
 await assert.rejects(assertAuthenticode(file,[pin]),/ni zaupanja/);
});
