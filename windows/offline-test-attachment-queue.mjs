// Transport must be explicitly supplied for a dedicated test workspace.
export function openTestAttachmentQueue({session,workspaceId,send,canUpload,online,events=globalThis,timers=globalThis}){
 if(workspaceId!=='windows-test')throw Error('Zahtevana je ločena testna baza.');
 const queue=session.configureAttachments({send,canUpload,isOnline:online});
 let active=null,closed=false;
 function drain(){
  if(closed||!online())return Promise.resolve();
  if(active)return active;
  active=Promise.resolve().then(()=>queue.drain()).finally(()=>{active=null;});
  return active;
 }
 const retry=()=>{void drain().catch(()=>{});};
 events.addEventListener('online',retry);
 const timer=timers.setInterval(retry,30000);
 return {
 async save(metadata,blob){if(closed)throw Error('Shramba je zaprta.');await queue.enqueue(metadata,blob);retry();},
 cache:(metadata,blob)=>queue.cache(metadata,blob),
 load:id=>queue.load(id),
 drain,
 async close(){closed=true;events.removeEventListener('online',retry);timers.clearInterval(timer);await active;}
 };
}
