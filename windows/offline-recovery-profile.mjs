// Isolated device rehearsal only. Input comes from a validated recovery plan.
// No network provider, production profile or synchronization session is opened.
import {openRecoveryDatabase} from './offline-indexeddb.mjs';
import {offlineStore} from './offline-store.mjs';
import {attachmentStore} from './offline-attachment-store.mjs';
import {acquireOfflineLock} from './offline-lock.mjs';

const sections=['clients','projects','offers','invoices','trash'];
const invalid=()=>Error('Obnovitveni paket ni popoln.');
const ownerFor=id=>{
 if(typeof id!=='string'||!id.trim())throw invalid();
 return 'recovery/'+id;
};

export async function installRecoveryProfile(user,password,{stamp,data,files,expected},readBlob){
 const owner=ownerFor(user),release=await acquireOfflineLock(owner);
 let db;
 try{
  db=await openRecoveryDatabase();
  if(await offlineStore(db,owner,password).load())throw Error('Obnovitveni profil ni prazen.');
  if(!Number.isFinite(Date.parse(stamp))||!Array.isArray(files)||
    sections.some(k=>!Array.isArray(data?.[k]))||Object.keys(data).length!==sections.length)throw invalid();
  const snapshot=structuredClone(data),refs=structuredClone(files);
  if(!Array.isArray(expected?.attachments)||sections.some(k=>!Array.isArray(snapshot[k])||snapshot[k].length!==expected[k]))throw invalid();
  const required=['readable-clients',...expected.attachments];
  for(const kind of ['offers','invoices'])for(const item of snapshot[kind])required.push('print-pdf-'+kind+'-'+item.id);
  for(const project of snapshot.projects)if(Object.keys(project.measurements??{}).length)required.push('print-pdf-project-'+project.id);
  const names=new Set(refs.map(f=>f.key));
  if(new Set(required).size!==required.length||required.length!==refs.length||required.some(k=>!names.has(k)))throw invalid();
  const staged=new Map(),storage={getItem:k=>staged.get(k),setItem:(k,v)=>staged.set(k,v)};
  const attachments=attachmentStore(storage,owner,password),catalog=[],seen=new Set();
  let total=0;
  for(const {key,hash} of refs){
   if(typeof key!=='string'||!key||seen.has(key))throw invalid();
   seen.add(key);
   const blob=await readBlob(key);
   if(!(blob instanceof Blob)||!blob.size||blob.size>24*1024*1024)throw invalid();
   total+=blob.size;
   if(total>64*1024*1024)throw Error('Preizkus podpira skupno do 64 MiB datotek.');
   const bytes=await blob.arrayBuffer();
   const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
   if(Array.from(digest,x=>x.toString(16).padStart(2,'0')).join('')!==hash)throw invalid();
   if(key==='readable-clients'||key.startsWith('print-pdf-')){
    const decode=new TextDecoder();
    if(decode.decode(bytes.slice(0,5))!=='%PDF-'||
      !decode.decode(bytes.slice(-1024)).trimEnd().endsWith('%%EOF'))throw invalid();
   }else if(!key.startsWith('attachment-'))throw invalid();
   const id=crypto.randomUUID();
   await attachments.save(id,{key},blob);
   catalog.push({id,key});
  }
  if(!seen.has('readable-clients'))throw invalid();
  await offlineStore(storage,owner,password).save({data:snapshot,baseline:{},revision:0,stamp,catalog});
  await db.installIfEmpty(staged);
  return catalog.length;
 }finally{db?.close();await release();}
}

export async function openRecoveryProfile(user,password){
 const owner=ownerFor(user),release=await acquireOfflineLock(owner);
 let db,closed=false,saving=false;
 async function close(){if(!closed){closed=true;db?.close();await release();}}
 try{
  db=await openRecoveryDatabase();
  const store=offlineStore(db,owner,password),snapshot=await store.load();
  if(!snapshot)throw Error('Ni obnovljenega profila.');
  const attachments=attachmentStore(db,owner,password);
  return {
   data:structuredClone(snapshot.data),stamp:snapshot.stamp,
   keys:snapshot.catalog.map(item=>item.key),
   async file(key){
    const ref=snapshot.catalog.find(item=>item.key===key);
    if(!ref||closed)throw invalid();
    const item=await attachments.load(ref.id);
    if(item?.metadata?.key!==key)throw invalid();
    return item.blob;
   },
   async saveMeasurements(projectId,measurements){
    if(saving)throw Error("Shranjevanje že poteka.");
    const next=structuredClone(snapshot);
    const project=next.data.projects.find(p=>p.id===projectId);
    if(!project||closed||!measurements||typeof measurements!=='object')throw invalid();
    project.measurements=structuredClone(measurements);
    next.revision++;
    saving=true;
    try{await store.save(next);}finally{saving=false;}
    Object.assign(snapshot,next);
    this.data=structuredClone(next.data);
   },close
  };
 }catch(error){await close();throw error;}
}
