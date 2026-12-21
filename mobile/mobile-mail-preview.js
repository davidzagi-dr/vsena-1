(() => {
 let busy=false;
 window.previewLocalMessage=async(button,state,local,documentPdf,photoPdf,loadPhoto,validatePdf)=>{
  if(busy)return;
  const panel=button.closest('#zg-compose');
  const status=panel.querySelector('[data-mail-status]');
  const draft=structuredClone(state);
  const to=draft.recipient.trim();
  if(!/^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(to)){
   status.textContent='Vpiši veljaven naslov prejemnika.';
   return;
  }
  busy=true;
  button.disabled=true;
  const files=[];
  let size=0;
  async function add(file){
   if(file.type!=='application/pdf')throw Error('Iz naprave lahko dodaš PDF ali fotografijo.');
   size+=file.size;
   if(size>6000000)throw Error('Priponke skupaj presegajo 6 MB.');
   await validatePdf(file,file.name);
   if(!file.name.toLowerCase().endsWith('.pdf'))throw Error('Preveri končnico datoteke PDF.');
   files.push(file);
  }
  async function photoFile(photo){
   try{return await photoPdf(photo);}
   catch{throw Error('Fotografije ni mogoče pretvoriti v PDF. Preveri datoteko '+photo.name+'.');}
  }
  try{
   status.textContent='Pripravljam priponke …';
   for(const key of draft.docs)await add(await documentPdf(key));
   for(const id of draft.files){
    const photo=await loadPhoto(id);
    if(!photo?.blob)throw Error('Fotografija ni več na voljo.');
    await add(await photoFile(photo));
   }
   for(const file of local){
    await add(file.type.startsWith('image/')?await photoFile({blob:file,name:file.name}):file);
   }
   if(!panel.isConnected||panel.hidden)return;
   if(JSON.stringify(state)!==JSON.stringify(draft)||panel.dataset.changed==='1'){
    throw Error('Osnutek se je spremenil. Ponovno odpri predogled.');
   }
   const dialog=document.createElement('dialog');
   dialog.id='local-mail-review';
   dialog.style.cssText='max-width:92vw;max-height:85dvh;overflow:auto;overflow-wrap:anywhere';
   function line(tag,text){
    const node=document.createElement(tag);node.textContent=text;dialog.append(node);return node;
   }
   line('h2','Predogled sporočila');
   line('p','Za '+to);
   line('strong',draft.subject||'(brez zadeve)');
   line('p',draft.message).style.whiteSpace='pre-wrap';
   const logo=document.createElement('img');
   logo.src='./logo%20kam.jpg';logo.alt='Kamnoseštvo Zagorc';
   logo.style.cssText='width:74px;height:74px;object-fit:contain;border:1px solid black;border-radius:50%';
   dialog.append(logo);
   line('p',window.mailSignature()).style.whiteSpace='pre-wrap';
   line('h3','Priponke ('+files.length+')');
   for(const file of files){
    const open=line('button',file.name+' · '+Math.ceil(file.size/1024)+' kB');
    open.className='btn';open.style.cssText='display:block;width:100%;margin-bottom:8px;white-space:normal';
    open.onclick=()=>window.kamenMobilePdf.openFile(file);
   }
   line('p','Lokalni osnutek. Pošiljanje je izključeno.');
   const close=line('button','Nazaj na urejanje');close.className='btn primary';
   close.onclick=()=>dialog.close();
   dialog.onclose=()=>dialog.remove();
   document.body.append(dialog);dialog.showModal();
   status.textContent='';
  }catch(error){status.textContent=error.message||'Priprava priponk ni uspela.';}
  finally{busy=false;button.disabled=false;}
 };
})();
