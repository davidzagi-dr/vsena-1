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

async function noRedirect(fetch,url,timeout){
 const signal=AbortSignal.timeout(timeout);
 const response=await fetch(url,{method:'GET',redirect:'error',cache:'no-store',signal});
 if(!response?.ok||response.redirected||response.status!==200||!response.body||(response.url&&response.url!==url)){
  await response?.body?.cancel().catch(()=>{});
  throw Error('Prenos posodobitve ni uspel.');
 }
 return {response,signal};
}
async function checkUpdate(policy,fetch=globalThis.fetch){
 const {response,signal}=await noRedirect(fetch,policy.manifestUrl,10000);
 const chunks=[];let total=0;
 for await(const part of response.body){
  signal.throwIfAborted();total+=part.byteLength;
  if(total>MAX_MANIFEST)throw Error('Opis posodobitve je prevelik.');
  chunks.push(Buffer.from(part));
 }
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
async function stageInstaller(m,{fetch=globalThis.fetch,tempRoot=os.tmpdir(),now=()=>Date.now()}={}){
 if(!issued.has(m)||m.expires<=now())throw Error('Posodobitev ni bila preverjena ali je potekla.');
 const dir=await mkdtemp(path.join(tempRoot,'kamenzagi-update-'));
 const file=path.join(dir,'update.exe');
 const cleanup=()=>rm(dir,{recursive:true,force:true});
 try{
  const {response,signal}=await noRedirect(fetch,m.url,180000);
  let length=0;
  const hash=createHash('sha256');
  const check=new Transform({transform(chunk,_,done){
   length+=chunk.length;
   if(length>m.size)return done(Error('Prenos presega podpisano velikost.'));
   hash.update(chunk);done(null,chunk);
  }});
  await pipeline(response.body,check,createWriteStream(file,{flags:'wx',mode:0o600}),{signal});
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
async function prepareAvailableUpdate(policy,{publisherPins,checkWindows=require('./desktop-authenticode.cjs').assertAuthenticode,...options}={}){
 const manifest=await checkUpdate(policy,options.fetch);
 if(!manifest)return null;
 const staged=await stageInstaller(manifest,options);
 try{
  await checkWindows(staged.file,publisherPins);
  await staged.reverify();
  return staged;
 }catch(error){await staged.cleanup();throw error;}
}
module.exports={updatePolicy,checkUpdate,stageInstaller,prepareAvailableUpdate,isVerifiedStaged:value=>stagedFiles.has(value),isNewerVersion:newer};
