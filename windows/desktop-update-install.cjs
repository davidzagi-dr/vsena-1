const fs=require('node:fs/promises');
const path=require('node:path');
const {randomUUID}=require('node:crypto');
const {assertAuthenticode}=require('./desktop-authenticode.cjs');
const {isVerifiedStaged,isNewerVersion}=require('./desktop-update-verifier.cjs');

const versionOK=value=>typeof value==='string'&&/^(0|[1-9]\d{0,7})\.(0|[1-9]\d{0,7})\.(0|[1-9]\d{0,7})$/.test(value);
const idOK=value=>typeof value==='string'&&/^[a-f0-9-]{36}$/.test(value);
const allowed=new Set(['prepared','launching','healthy']);
const validate=record=>record?.schema===1&&idOK(record.id)&&allowed.has(record.phase)&&versionOK(record.from)&&
 versionOK(record.to)&&record.from!==record.to&&Number.isSafeInteger(record.at);

// Keep only versions and update state in this small recovery journal. Business
// data stays in the already-encrypted profile, untouched by the installer.
function updateJournal(profileDir){
 const file=path.join(profileDir,'desktop-update-state.json');
 async function read(){
  let bytes;
  try{const info=await fs.stat(file);if(info.size>4096)throw Error('Zapis posodobitve je poškodovan.');bytes=await fs.readFile(file);}
  catch(error){if(error.code==='ENOENT')return null;throw error;}
  const record=JSON.parse(bytes.toString('utf8'));
  if(!validate(record))throw Error('Zapis posodobitve je poškodovan.');
  return record;
 }
 async function write(record){
  if(!validate(record))throw Error('Neveljaven zapis posodobitve.');
  const temp=path.join(profileDir,'.desktop-update-'+randomUUID()+'.tmp');
  let fileHandle;
  try{
   fileHandle=await fs.open(temp,'wx',0o600);
   await fileHandle.writeFile(JSON.stringify(record));
   await fileHandle.sync();
   await fileHandle.close();fileHandle=undefined;
   await fs.rename(temp,file);
  }finally{await fileHandle?.close();await fs.rm(temp,{force:true});}
 }
 return {read,write};
}

function createUpdateInstaller({version,journal,checkWindows=assertAuthenticode,publisherPins,quiesce,launchInstaller,now=()=>Date.now(),isStaged=isVerifiedStaged}){
 if(!versionOK(version))throw Error('Neveljavna nameščena različica.');
 let busy=false;
 return {
  async apply(staged){
   if(busy)throw Error('Namestitev že poteka.');
   busy=true;
   let release,awaitingRestart=false;
   try{
    if(!isStaged(staged)||!versionOK(staged.version)||!isNewerVersion(staged.version,version))throw Error('Ni preverjene nove različice.');
    const previous=await journal.read();
    if(previous?.phase==='launching')throw Error('Najprej razreši prejšnjo namestitev.');
    await staged.reverify();
    await checkWindows(staged.file,publisherPins);
    // The editor must take an exclusive, cancellable freeze before a durable
    // flush. A rejected/false flush is never permission to close or install.
    const frozen=await quiesce();
    if(typeof frozen?.release!=='function')throw Error('Urejevalnika ni mogoče varno ustaviti.');
    release=()=>frozen.release();
    if(await frozen.flush()!==true)throw Error('Spremembe niso trajno shranjene.');
    await staged.reverify();
    const record={schema:1,id:randomUUID(),phase:'prepared',from:version,to:staged.version,at:now()};
    await journal.write(record);
    // Launch acceptance is not installation success. This state is saved first
    // so an interruption cannot be misreported as a completed update.
    await journal.write({...record,phase:'launching'});
    let attempted=false;
    try{
     if(frozen.current && !frozen.current())throw Error('Okno je bilo zamenjano.');
     await staged.reverify();
     if(frozen.current && !frozen.current())throw Error('Okno je bilo zamenjano.');
     if(await frozen.flush()!==true)throw Error('Stanje urejevalnika se je spremenilo. Ponovno shrani spremembe.');
     if(frozen.current && !frozen.current())throw Error('Okno je bilo zamenjano.');
     attempted=true;
     await launchInstaller(staged.file);
    }catch(error){
     // Only a confirmed pre-spawn failure may be retried automatically.
     if(!attempted||error?.beforeSpawn===true)await journal.write(record);
     throw error;
    }
    awaitingRestart=true;
    return 'awaiting-restart';
   }finally{
    try{if(!awaitingRestart)await release?.();}finally{busy=false;}
   }
  },
  async acknowledgeRetained({confirm,verifyReady}){
   if(busy)return false;
   busy=true;
   try{
    const old=await journal.read();
    if(old?.phase!=='launching'||old.from!==version||!isNewerVersion(old.to,version))return false;
    if(await confirm(old.to)!==true||await verifyReady()!==true)return false;
    const latest=await journal.read();
    if(latest?.id!==old.id||latest.phase!=='launching')return false;
    await journal.write({...old,phase:'prepared',at:now()});
    return true;
   }finally{busy=false;}
  },
  async recover({verifyReady}){
   const state=await journal.read();
   if(!state||state.phase==='healthy')return 'idle';
   if(state.phase==='prepared')return 'not-started';
   if(state.to!==version)return state.from===version?'old-version-retained':'recovery-needed';
   // Called only after the actual new app loaded and can read its encrypted
   // profile. Merely seeing a new executable is not enough.
   if(await verifyReady()!==true)return 'recovery-needed';
   await journal.write({...state,phase:'healthy'});
   return 'updated';
  },
 };
}
// Only called from the main-process installer after both signature checks.
// NSIS receives its destination as the last unquoted /D argument.
function launchWindowsUpdate(file,{platform=process.platform,exe=process.execPath,spawn=require('node:child_process').spawn}={}){
 return new Promise((resolve,reject)=>{
  const failed=()=>reject(Object.assign(Error('Windows ni zagnal posodobitve.'),{beforeSpawn:true}));
  if(platform!=='win32'||!path.win32.isAbsolute(file)||path.win32.basename(file)!=='update.exe'||
     !path.win32.isAbsolute(exe)||!exe.toLowerCase().endsWith('.exe'))return failed();
  let child;
  try{
   child=spawn(file,['/S','/D='+path.win32.dirname(exe)],{
    detached:true,stdio:'ignore',shell:false,windowsVerbatimArguments:true,
   });
  }catch{return failed();}
  child.once('error',failed);
  child.once('spawn',()=>{resolve();child.unref();});
 });
}
module.exports={updateJournal,createUpdateInstaller,launchWindowsUpdate};
