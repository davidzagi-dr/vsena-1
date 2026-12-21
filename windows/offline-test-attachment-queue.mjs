// Transport must be explicitly supplied for a dedicated test workspace.
export function openTestAttachmentQueue({session,workspaceId,send,canUpload,online,events=globalThis,timers=globalThis,catalog,onPending}){
 if(workspaceId!=='windows-test')throw Error('Zahtevana je ločena testna baza.');
 const queue=session.configureAttachments({send,canUpload,isOnline:online});
 let active=null,closed=false;
 async function report(){
  if(!onPending||closed)return;
  try{
   const ids=await queue.pendingIds();
   if(!closed)onPending(ids.filter(id=>!catalog?.isDeleted(id)).length);
  }catch{if(!closed)onPending(null);}
 }
 function drain(){
  if(closed||!online())return Promise.resolve();
  if(active)return active;
  active=Promise.resolve().then(async()=>{
   if(catalog){
    for(const id of await queue.pendingIds())if(catalog.isDeleted(id))await queue.cancelUpload(id);
   }
   return queue.drain();
  }).finally(async()=>{await report();active=null;});
  return active;
 }
 const retry=()=>{void drain().catch(()=>{});};
 events.addEventListener('online',retry);
 const timer=timers.setInterval(retry,30000);
 return {
 async save(metadata,blob){if(closed)throw Error('Shramba je zaprta.');await queue.enqueue(metadata,blob);await report();retry();},
 report,
 cache:(metadata,blob)=>queue.cache(metadata,blob),
 load:id=>queue.load(id),
 drain,
 async close(){closed=true;events.removeEventListener('online',retry);timers.clearInterval(timer);await active;}
 };
}
