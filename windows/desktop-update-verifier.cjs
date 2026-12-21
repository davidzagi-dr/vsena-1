const {createHash,createPublicKey,verify}=require('node:crypto');
const {mkdtemp,rm,chmod}=require('node:fs/promises');
const {createWriteStream,createReadStream}=require('node:fs');
const {Transform}=require('node:stream');
const {pipeline}=require('node:stream/promises');
const path=require('node:path');
const os=require('node:os');

const MAX_MANIFEST=32*1024;
const MAX_INSTALLER=300*1024*1024;
const DAY=86400000;
const PROJECT='si.zagorc.kamenzagi';
const domain=Buffer.from('kamenZAGI desktop update manifest v1\n','utf8');
const issued=new WeakSet();
const stagedFiles=new WeakSet();
const bytes=(text,expected)=>typeof text==='string'&&/^[a-zA-Z0-9_-]+$/.test(text)&&
  Buffer.from(text,'base64url').toString('base64url')===text&&(!expected||Buffer.from(text,'base64url').length===expected);
function semver(text){
 if(typeof text!=='string'||!/^(0|[1-9]\d{0,7})\.(0|[1-9]\d{0,7})\.(0|[1-9]\d{0,7})$/.test(text))throw Error('Neveljavna različica posodobitve.');
 return text.split('.').map(Number);
}
function newer(a,b){
 const left=semver(a),right=semver(b);
 for(let i=0;i<3;i++)if(left[i]!==right[i])return left[i]>right[i];
 return false;
}
function exactKeys(o,expected){return o&&typeof o==='object'&&Object.keys(o).sort().join(',')===expected;}
function trustedOrigin(origin){
 const u=new URL(origin);
 if(u.origin!==origin||u.protocol!=='https:'||u.port)throw Error('Neveljavna distribucijska domena.');
 return origin;
}
function updatePolicy({origin,channel,arch,version,publicKeys,now=()=>Date.now()}){
 trustedOrigin(origin);semver(version);
 if(!['development','stable'].includes(channel)||!['x64','arm64'].includes(arch))throw Error('Neveljavna izdaja.');
 const keys=new Map(Object.entries(publicKeys||{}).map(([id,input])=>{
  const key=input?.type==='public'?input:createPublicKey(input);
  if(!/^[a-z0-9_-]{1,32}$/.test(id)||key.asymmetricKeyType!=='ed25519')throw Error('Neveljaven javni ključ.');
  return [id,key];
 }));
 if(!keys.size)throw Error('Posodobitve nimajo zaupanja vrednega javnega ključa.');
 function read(raw){
  if(typeof raw!=='string'||Buffer.byteLength(raw)>MAX_MANIFEST)throw Error('Neveljaven opis posodobitve.');
  const envelope=JSON.parse(raw);
  if(!exactKeys(envelope,'keyId,payload,signature')||typeof envelope.keyId!=='string'||
     !bytes(envelope.payload)||!bytes(envelope.signature,64))throw Error('Neveljaven podpis posodobitve.');
  const key=keys.get(envelope.keyId),payload=Buffer.from(envelope.payload,'base64url');
  if(!key||!verify(null,Buffer.concat([domain,payload]),key,Buffer.from(envelope.signature,'base64url')))throw Error('Podpis posodobitve ni zaupanja vreden.');
  const m=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(payload));
  if(!exactKeys(m,'arch,channel,expires,issuedAt,path,project,schema,sha256,size,version')||m.schema!==1||
     m.project!==PROJECT||m.channel!==channel||m.arch!==arch)throw Error('Posodobitev pripada drugi izdaji.');
  if(!newer(m.version,version))return null;
  const time=now();
  if(!Number.isSafeInteger(time)||!Number.isSafeInteger(m.issuedAt)||!Number.isSafeInteger(m.expires)||
     m.issuedAt>time+600000||m.expires<=time||m.expires<=m.issuedAt||m.expires-m.issuedAt>14*DAY)throw Error('Opis posodobitve je potekel ali še ni veljaven.');
  const expected='/dist/'+channel+'/kamenZAGI-Setup-'+m.version+'-'+arch+'.exe';
  if(m.path!==expected||typeof m.sha256!=='string'||!/^[a-f0-9]{64}$/.test(m.sha256)||
     !Number.isSafeInteger(m.size)||m.size<1||m.size>MAX_INSTALLER)throw Error('Neveljavna namestitvena datoteka.');
  const result=Object.freeze({url:origin+expected,version:m.version,size:m.size,sha256:m.sha256,expires:m.expires});
  issued.add(result);
  return result;
 }
 return Object.freeze({read,manifestUrl:origin+'/dist/'+channel+'/'+arch+'.manifest.json'});
}

// Retry only a known temporary transport failure, never a validation or storage error.
class InterruptedDownload extends Error {}
function transportFailure(error,signal){
 signal?.throwIfAborted();
 const code=error?.cause?.code??error?.code;
 if(['ECONNRESET','ETIMEDOUT','EAI_AGAIN','ENETUNREACH','EHOSTUNREACH','UND_ERR_SOCKET',
     'UND_ERR_CONNECT_TIMEOUT','UND_ERR_BODY_TIMEOUT'].includes(code)||error?.name==='TimeoutError')
  throw new InterruptedDownload('Povezava med prenosom je bila prekinjena.',{cause:error});
 throw error;
}
async function noRedirect(fetch,url,timeout,cancel){
 const timeoutSignal=AbortSignal.timeout(timeout);
 const signal=cancel?AbortSignal.any([timeoutSignal,cancel]):timeoutSignal;
 let response;
 try{response=await fetch(url,{method:'GET',redirect:'error',cache:'no-store',signal});}catch(error){transportFailure(error,cancel);}
 if(!response?.ok||response.redirected||response.status!==200||!response.body||(response.url&&response.url!==url)){
  await response?.body?.cancel().catch(()=>{});
  if(!response?.redirected&&(!response?.url||response.url===url)&&[408,502,503,504].includes(response?.status)&&
     !response.headers?.has('retry-after'))throw new InterruptedDownload('Strežnik za posodobitve je začasno nedosegljiv.');
  throw Error('Prenos posodobitve ni uspel.');
 }
 return {response,signal};
}
async function checkUpdate(policy,fetch=globalThis.fetch,cancel){
 const {response,signal}=await noRedirect(fetch,policy.manifestUrl,10000,cancel);
 const chunks=[];let total=0;
 try{for await(const part of response.body){
  signal.throwIfAborted();total+=part.byteLength;
  if(total>MAX_MANIFEST)throw Error('Opis posodobitve je prevelik.');
  chunks.push(Buffer.from(part));
 }}catch(error){transportFailure(signal.aborted?signal.reason:error,cancel);}
 return policy.read(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks,total)));
}

async function verifyFile(file,m){
 const hash=createHash('sha256');let size=0;
 for await(const chunk of createReadStream(file)){
  size+=chunk.length;
  if(size>m.size)throw Error('Napačna velikost posodobitve.');
  hash.update(chunk);
 }
 if(size!==m.size||hash.digest('hex')!==m.sha256)throw Error('Vsebina posodobitve se ne ujema s podpisom.');
}
async function stageInstaller(m,{fetch=globalThis.fetch,tempRoot=os.tmpdir(),now=()=>Date.now(),signal:cancel}={}){
 if(!issued.has(m)||m.expires<=now())throw Error('Posodobitev ni bila preverjena ali je potekla.');
 const dir=await mkdtemp(path.join(tempRoot,'kamenzagi-update-'));
 const file=path.join(dir,'update.exe');
 const cleanup=()=>rm(dir,{recursive:true,force:true});
 try{
  const {response,signal}=await noRedirect(fetch,m.url,180000,cancel);
  let length=0;
  const hash=createHash('sha256');
  const check=new Transform({transform(chunk,_,done){
   length+=chunk.length;
   if(length>m.size)return done(Error('Prenos presega podpisano velikost.'));
   hash.update(chunk);done(null,chunk);
  }});
  try{await pipeline(response.body,check,createWriteStream(file,{flags:'wx',mode:0o600}),{signal});}
  catch(error){transportFailure(signal.aborted?signal.reason:error,cancel);}
  if(length!==m.size||hash.digest('hex')!==m.sha256)throw Error('Vsebina posodobitve se ne ujema s podpisom.');
  if(m.expires<=now())throw Error("Posodobitev je potekla.");
  await chmod(file,0o400);
  const staged=Object.freeze({file,version:m.version,cleanup,async reverify(){
   if(m.expires<=now())throw Error('Posodobitev je potekla.');
   await verifyFile(file,m);
  }});
  stagedFiles.add(staged);
  return staged;
 }catch(error){await cleanup();throw error;}
}
// One complete, fail-closed download attempt. The caller never receives an
// untrusted package or a partial file; no installer is executed here.
async function prepareVerifiedInstaller(manifest,{publisherPins,checkWindows=require('./desktop-authenticode.cjs').assertAuthenticode,...options}={}){
 const staged=await stageInstaller(manifest,options);
 try{
  await checkWindows(staged.file,publisherPins);
  await staged.reverify();
  return staged;
 }catch(error){await staged.cleanup();throw error;}
}
async function prepareAvailableUpdate(policy,options={}){
 const manifest=await checkUpdate(policy,options.fetch,options.signal);
 return manifest?prepareVerifiedInstaller(manifest,options):null;
}

// Configuration is embedded by the isolated build process, not supplied by
// the renderer or downloaded from a server. Ordinary builds stay disabled.
function updateBuildConfig(raw,{isolated,version,arch}){
 if(raw==null)return null;
 if(!isolated)throw Error('Posodobitve zahtevajo ločen razvojni paket.');
 if(typeof raw!=='string'||Buffer.byteLength(raw)>MAX_MANIFEST)throw Error('Neveljavne nastavitve posodobitev.');
 const config=JSON.parse(raw);
 if(!exactKeys(config,'origin,publicKeys,publisherPins')||!Array.isArray(config.publisherPins)||
    !config.publisherPins.length||!config.publisherPins.every(pin=>typeof pin==='string'&&/^[a-f0-9]{64}$/.test(pin))||
    !config.publicKeys||Object.values(config.publicKeys).some(key=>typeof key!=='string'||!key.includes('BEGIN PUBLIC KEY')))throw Error('Manjkajo zaupanja vredni podpisi posodobitev.');
 const policy=updatePolicy({origin:config.origin,channel:'development',arch,version,publicKeys:config.publicKeys});
 return {config,policy,publisherPins:config.publisherPins};
}

// Serialize checks, avoid downloading an identical installer repeatedly,
// and remove prepared files on shutdown or when a different release arrives.
function createUpdateMonitor(policy,options={}){
 let pending=null,manifest=null,flight=null,closed=false,applying=null;
 const cancel=new AbortController();
 const signal=options.signal?AbortSignal.any([options.signal,cancel.signal]):cancel.signal;
 const now=options.now??Date.now;
 const wait=options.retryWait??((ms,signal)=>require('node:timers/promises').setTimeout(ms,null,{signal}));
 async function pollWithRetry(){
  const delays=[5000,20000];
  for(let attempt=0;;attempt++){
   try{return await run();}
   catch(error){
    if(closed||signal.aborted||!(error instanceof InterruptedDownload)||attempt>=delays.length)throw error;
    // stageInstaller has already removed partial bytes. Re-read the current
    // release description in case a package was replaced or withdrawn.
    await wait(delays[attempt],signal);
    signal.throwIfAborted();
   }
  }
 }
 async function discard(){
  const old=pending;pending=null;manifest=null;
  await old?.cleanup();
 }
 async function run(){
  const next=await checkUpdate(policy,options.fetch,signal);
  if(closed)return null;
  if(!next){await discard();return null;}
  if(pending&&manifest.expires===next.expires&&manifest.version===next.version&&manifest.sha256===next.sha256&&manifest.size===next.size){
   try{await pending.reverify();return {version:next.version,newlyPrepared:false};}
   catch{await discard();}
  }
  await discard();
  const staged=await prepareVerifiedInstaller(next,{...options,signal});
  if(closed){await staged.cleanup();return null;}
  pending=staged;manifest=next;
  return {version:next.version,newlyPrepared:true};
 }
 return {
  available(){
   if(closed||flight||applying||!pending||manifest.expires<=now())return null;
   return Object.freeze({version:manifest.version,sha256:manifest.sha256});
  },
  async install(selection,installer){
   if(closed||flight||applying||!pending||manifest.expires<=now()||!selection||selection.version!==manifest.version||
      selection.sha256!==manifest.sha256)throw Error('Izbrana posodobitev ni več na voljo.');
   const selected=pending;
   applying=Promise.resolve().then(()=>installer.apply(selected));
   try{
    const status=await applying;
    if(status!=='awaiting-restart')throw Error('Namestitev ni potrjena.');
    // The running installer owns the file now. Do not remove it on app exit.
    pending=null;manifest=null;closed=true;
    return status;
   }finally{applying=null;}
  },
  poll(){
   if(applying)return Promise.resolve(null);
   if(closed)return Promise.resolve(null);
   if(!flight)flight=pollWithRetry().catch(async error=>{
    // A failed refresh must not leave the previous offer selectable.
    await discard();throw error;
   }).finally(()=>{flight=null;});
   return flight;
  },
  async close(){closed=true;cancel.abort();await flight?.catch(()=>{});await applying?.catch(()=>{});await discard();},
 };
}
module.exports={updatePolicy,checkUpdate,stageInstaller,prepareAvailableUpdate,updateBuildConfig,createUpdateMonitor,isVerifiedStaged:value=>stagedFiles.has(value),isNewerVersion:newer};
