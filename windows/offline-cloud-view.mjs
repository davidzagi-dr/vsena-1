import {bindSyncStatus} from './offline-sync-status.mjs';
// Read-only overview: all remote strings are rendered as text, never HTML.
export function renderCloudOverview(root,data){
 const doc=root.ownerDocument;
 const fragment=doc.createDocumentFragment();
 for(const [key,label] of [['clients','Stranke'],['projects','Projekti'],['offers','Ponudbe'],['invoices','Računi']]){
  const section=doc.createElement('section');
  const records=Array.isArray(data?.[key])?data[key]:[];
  const heading=doc.createElement('h2');heading.textContent=label+' ('+records.length+')';section.append(heading);
  const list=doc.createElement('ul');
  for(const record of records){
   const item=doc.createElement('li');
   const client=data?.clients?.find(c=>c.id===record.client);
   item.textContent=[record.number,record.name||record.desc,client?.name,record.status].filter(Boolean).join(' – ')||'Brez naziva';
   list.append(item);
  }
  section.append(list);fragment.append(section);
 }
 root.replaceChildren(fragment);
}
export function bindCloudOverview({reader,root,status,refresh,online=()=>globalThis.navigator?.onLine!==false,events=globalThis}){
 let active=null,disposed=false;
 const show=bindSyncStatus(status);
 const draw=()=>renderCloudOverview(root,reader.data);
 draw();
 status.textContent=reader.data?'Lokalna kopija':'Podatki še niso preneseni';
 function load(){
  if(disposed)return Promise.resolve();
  if(active)return active;
  if(!online()){show('offline');return Promise.resolve();}
  refresh.disabled=true;show('syncing');
  active=Promise.resolve().then(()=>reader.refresh()).then(()=>{
   if(!disposed){draw();show(online()?'synced':'offline');}
  }).catch(error=>{
   if(disposed)return;
   if(String(error.message).startsWith('AUTH_REQUIRED'))status.textContent='Potrebna je prijava';
   else show(String(error.message).startsWith('SYNC_CONFLICT')?'conflict':online()?'retry':'offline');
  }).finally(()=>{active=null;if(!disposed)refresh.disabled=false;});
  return active;
 }
 const reconnect=()=>{void load();};
 const disconnect=()=>{if(!disposed)show('offline');};
 events.addEventListener?.('online',reconnect);
 events.addEventListener?.('offline',disconnect);
 refresh.addEventListener('click',load);
 return {load,dispose(){disposed=true;events.removeEventListener?.('online',reconnect);events.removeEventListener?.('offline',disconnect);refresh.disabled=true;refresh.removeEventListener('click',load);return active??Promise.resolve();}};
}
