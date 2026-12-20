// The underlying editor serializes complete snapshots. Keep only the most
// recent unconfirmed one in memory, never in an unencrypted browser store.
export function recoverableSave({write,flush,conflict=()=>false,report=()=>{},prepareRetry=x=>x}){
 let version=0,failed=null,pending=null;
 const notify=()=>report({busy:!!pending,failed:!!failed,quota:failed?.error?.name==='QuotaExceededError'});
 function save(data){
  const copy=structuredClone(data),current=++version;
  let result;
  try{result=write(copy);}catch(error){result=Promise.reject(error);}
  const task=Promise.resolve(result).then(value=>{
   if(current===version)failed=null;
   return value;
  },error=>{
   // Conflict drafts have their own durable review and resolution path.
   if(current===version)failed=conflict()?null:{data:copy,error};
   throw error;
  }).finally(()=>{
   if(current===version){pending=null;notify();}
  });
  pending=task;notify();
  return task;
 }
 return {
  save,
  get unsafe(){return !!pending||!!failed;},
  retry(){
   if(pending)return pending;
   if(!failed)return Promise.resolve();
   if(conflict())return Promise.reject(Error('Najprej preglej konflikt.'));
   return save(prepareRetry(structuredClone(failed.data)));
  },
  async flush(){
   for(;;){
    const current=version;
    if(pending)await pending.catch(()=>{});
    if(current!==version)continue;
    if(failed)throw failed.error;
    await flush();
    if(current===version)return;
   }
  }
 };
}

export function protectSaves({conflict,prepareRetry,onFailure}={}){
 const bar=document.createElement('section'),message=document.createElement('span'),retry=document.createElement('button');
 bar.id='kz-save-warning';bar.hidden=true;bar.setAttribute('role','alert');
 bar.style.cssText='position:fixed;top:env(safe-area-inset-top,0px);left:0;right:0;z-index:2147483647;background:#fff2cf;color:#552c08;padding:10px 14px;box-shadow:0 3px 12px #0002';
 retry.type='button';retry.textContent='Ponovi shranjevanje';retry.className='btn secondary';
 retry.style.cssText='min-height:44px;margin:4px 8px';
 bar.append(message,retry);document.body.append(bar);
 const recovery=recoverableSave({write:window.zagPreviewSave,flush:window.zagPreviewFlush,conflict,prepareRetry,
  report({busy,failed,quota}){
   bar.hidden=!failed;retry.disabled=busy;
   if(!failed)return;
   onFailure?.();
   message.textContent=busy?'Ponovno shranjujem …':
    (quota?'Na napravi ni dovolj prostora. Sprosti prostor brez brisanja podatkov aplikacije. ':'Shranjevanje ni uspelo. ')+
    'Zadnje spremembe so samo v pomnilniku. Aplikacijo pusti odprto.';
  }
 });
 retry.onclick=async()=>{
  try{await recovery.retry();if(!recovery.unsafe)toast('Spremembe so shranjene na napravi.');}
  catch{if(conflict?.())toast('Najprej preglej konflikt.');}
 };
 window.addEventListener('beforeunload',event=>{
  if(recovery.unsafe){event.preventDefault();event.returnValue=true;}
 });
 window.zagPreviewSave=recovery.save;
 window.zagPreviewFlush=recovery.flush;
}
