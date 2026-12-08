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
    await launchInstaller(staged.file);
    awaitingRestart=true;
    return 'awaiting-restart';
   }finally{
    try{if(!awaitingRestart)await release?.();}finally{busy=false;}
   }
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
module.exports={updateJournal,createUpdateInstaller};
