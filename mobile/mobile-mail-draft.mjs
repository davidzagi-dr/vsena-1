// One encrypted local draft per account and backend. Device files never enter the upload queue.
export async function openMailDraft(session,model){
 const store=session.configureAttachments({isOnline:()=>false,canUpload:async()=>false,send:async()=>{throw Error('Lokalna priloga');}});
 const saved=await session.restore();
 let committed=saved?.data,revision=saved?.revision||0;
 const ids=new WeakMap(),cached=new Set();
 if(committed){
  const files=[];
  for(const id of committed.device){
   const item=await store.load(id);
   if(!item)throw Error('Manjka priloga osnutka.');
   const file=new File([item.blob],item.metadata.name,{type:item.blob.type});
   ids.set(file,id);cached.add(id);files.push(file);
  }
  model.restore(committed,files);
 }
 let tail=Promise.resolve(),timer,version=0,dirty=false;
 function changed(){
  dirty=true;version++;
  clearTimeout(timer);
  model.status('Shranjujem osnutek …');
  timer=setTimeout(()=>void flush().catch(()=>{}),350);
 }
 async function write(){
  if(!dirty)return;
  const start=version;
  const {data,files}=model.capture();
  if(files.reduce((sum,f)=>sum+f.size,0)>6000000)throw Error('Priponke presegajo 6 MB.');
  data.device=[];
  for(const file of files){
   if(!ids.has(file))ids.set(file,crypto.randomUUID());
   const id=ids.get(file);
   if(!cached.has(id)){
    await store.cache({id,name:file.name,projectId:'local-mail'},file);
    cached.add(id);
   }
   data.device.push(id);
  }
  if(JSON.stringify(data)!==JSON.stringify(committed)){
   await session.persist(data,{},++revision);
   committed=data;
  }
  for(const id of cached)if(!data.device.includes(id)){await store.remove(id);cached.delete(id);}
  if(start===version){
   dirty=false;
   model.status('Osnutek shranjen na napravi.');
  }
 }
 function flush(){
  clearTimeout(timer);
  const task=tail.then(async()=>{while(dirty)await write();});
  tail=task.catch(()=>model.status('Osnutek ni shranjen. Preveri prostor in velikost priponk ter poskusi znova.'));
  return task;
 }
 return {changed,flush,get dirty(){return dirty;}};
}

export async function installMailDraft(session,state,company){
 let signature='',lastStatus='';
 const model={
  restore(data,files){
   Object.assign(state,data.fields);
   signature=data.signature||'';
   window.draftDeviceFiles.set(files);
   for(const [id,name] of data.names)window.zgPhotoNames.set(id,name);
   lastStatus='Osnutek obnovljen s te naprave.';
  },
  capture(){
   const {recipient,client,subject,message,docs,files}=state;
   return {data:{fields:structuredClone({recipient,client,subject,message,docs,files}),signature,
    names:files.map(id=>[id,window.zgPhotoNames.get(id)||'Fotografija'])},files:window.draftDeviceFiles.get()};
  },
  status(text){
   lastStatus=text;
   const node=document.querySelector('[data-draft-status]');
   if(node)node.textContent=text;
   const retry=document.querySelector('[data-retry-draft]');
   if(retry)retry.hidden=!text.startsWith('Osnutek ni shranjen');
  }
 };
 const draft=await openMailDraft(session,model);
 const fallback=[company.name,company.address,company.phone,company.email,company.website].filter(Boolean).join('\n');
 window.mailSignature=()=>signature||fallback;
 window.draftChanged=draft.changed;
 window.retryMailDraft=()=>void draft.flush().catch(()=>{});
 window.showDraftSignature=async panel=>{
  model.status(lastStatus);
  const output=panel.querySelector('[data-signature]');
  output.textContent=window.mailSignature();
  if(!navigator.onLine)return;
  try{
   const result=await window.draftDeviceFiles.signature();
   if(!panel.isConnected||typeof result.signature!=='string')return;
   const template=document.createElement('template');
   template.innerHTML=result.signature;
   const content=template.content;
   content.querySelectorAll('script,style,svg,iframe,object,form').forEach(e=>e.remove());
   content.querySelectorAll('br,div,p,tr,li').forEach(e=>e.after('\n'));
   const next=content.textContent.replace(/\n{3,}/g,'\n\n').trim().slice(0,4000);
   if(signature!==next){signature=next;draft.changed();}
   output.textContent=window.mailSignature();
  }catch{/* Offline profile or unavailable Gmail: keep this account's local signature. */}
 };
 document.addEventListener('input',event=>{if(event.target.closest('#zg-compose'))draft.changed();});
 const previous=window.zagPreviewFlush;
 window.zagPreviewFlush=async()=>{await draft.flush();await previous();};
 const save=()=>void draft.flush().catch(()=>{});
 document.addEventListener('visibilitychange',()=>{if(document.hidden)save();});
 window.addEventListener('pagehide',save);
 window.addEventListener('beforeunload',event=>{if(draft.dirty){save();event.preventDefault();event.returnValue='';}});
}
