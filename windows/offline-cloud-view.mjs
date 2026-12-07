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
export function bindCloudOverview({reader,root,status,refresh}){
 let active=false;
 const draw=()=>renderCloudOverview(root,reader.data);
 draw();
 status.textContent=reader.data?'Lokalna kopija':'Podatki še niso preneseni';
 async function load(){
  if(active)return;active=true;refresh.disabled=true;status.textContent='Prenos podatkov…';
  try{await reader.refresh();draw();status.textContent='Podatki osveženi';}
  catch(error){status.textContent=String(error.message).startsWith('AUTH_REQUIRED')?'Potrebna je prijava':'Prenos ni uspel – lokalna kopija ostaja';}
  finally{active=false;refresh.disabled=false;}
 }
 refresh.addEventListener('click',load);
 return {load,dispose(){refresh.removeEventListener('click',load);}};
}
