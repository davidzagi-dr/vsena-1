import {createSupabaseTransport} from './offline-supabase-transport.mjs';

const labels={clients:'Stranke',projects:'Projekti',offers:'Ponudbe',invoices:'Računi'};
function same(a,b){
 if(a===b)return true;
 if(!a||!b||typeof a!=='object'||typeof b!=='object'||Array.isArray(a)!==Array.isArray(b))return false;
 const keys=Object.keys(a);
 return keys.length===Object.keys(b).length&&keys.every(key=>Object.hasOwn(b,key)&&same(a[key],b[key]));
}

export async function checkSharedWorkspace({client,userId,workspaceId,allowExistingRead=false},local){
 if(!['windows-test','zagorc'].includes(workspaceId))throw Error('Unknown workspace');
 const {revision,data}=await createSupabaseTransport({client,userId,workspaceId,allowExistingRead}).read();
 const snapshot=local();
 const rows=Object.entries(labels).map(([key,label])=>{
  const here=snapshot?.[key],there=data[key];
  if(!Array.isArray(here)||!Array.isArray(there))throw Error('Invalid remote state');
  return {label,local:here.length,remote:there.length,equal:same(here,there)};
 });
 return {revision,rows};
}

export function mountConnectionCheck({client,userId},local){
 const root=document.getElementById('app');
 function mount(){
  const slot=root.querySelector('#zag-sync-slot');
  if(!slot||root.querySelector('#shared-connection'))return;
  const panel=document.createElement('section');
  panel.className='panel spaced';
  panel.id='shared-connection';
  panel.innerHTML='<h2>Skupni testni podatki</h2><button type="button" class="btn">Preveri povezavo</button><div role="status" style="white-space:pre-line">Primerjava brez sprememb. Fotografije in priponke niso vključene.</div>';
  const button=panel.querySelector('button'),status=panel.querySelector('[role=status]');
  button.onclick=async()=>{
   if(button.disabled)return;
   button.disabled=true;
   status.textContent='Preverjam dostop in podatke …';
   try{
    if(!navigator.onLine)throw Error('OFFLINE');
    const {revision,rows}=await checkSharedWorkspace({client,userId,workspaceId:'windows-test'},local);
    if(!panel.isConnected)return;
    status.textContent=['Različica '+revision+' · naprava / strežnik',
     ...rows.map(row=>row.label+'  '+row.local+' / '+row.remote+' · '+(row.equal?'enako':'razlika')),
     rows.some(row=>!row.equal)?'Preveri čakajoče spremembe in spore pri sinhronizaciji.':'Primerjane zbirke se ujemajo.'
    ].join('\n');
   }catch(error){
    if(!panel.isConnected)return;
    status.textContent=error.message==='AUTH_REQUIRED'?'Dostop ni potrjen. Preveri prijavo in odobritev.':
     error.message==='Invalid remote state'?'Podatki so nepopolni. Primerjava ni mogoča.':
     !navigator.onLine?'Ni internetne povezave.':'Povezave ni bilo mogoče preveriti. Poskusi znova.';
   }finally{button.disabled=false;}
  };
  slot.after(panel);
 }
 new MutationObserver(mount).observe(root,{childList:true});
 mount();
}
