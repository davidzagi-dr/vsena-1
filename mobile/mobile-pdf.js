(() => {
 let render,renderHtml;
 const native=window.Capacitor?.isNativePlatform?.()===true;
 const plugins=window.Capacitor?.Plugins;
 const directory='CACHE',folder='kz-preview-pdf';
 let current=null;
 function safeName(name){
  return (String(name||'Dokument.pdf').replace(/[^\p{L}\p{N} ._-]/gu,'-').replace(/^[. ]+/, '').slice(0,100).replace(/\.pdf$/i,'')||'Dokument')+'.pdf';
 }
 async function cleanup(){
  const fs=plugins?.Filesystem;
  if(!native||!fs)return;
  try{
   const {files}=await fs.readdir({directory,path:folder});
   for(const name of files){
    const value=typeof name==='string'?name:name.name;
    const match=/^(\d{13})-[a-f0-9-]{36}$/.exec(value);
    if(match&&Date.now()-Number(match[1])>86400000)try{await fs.rmdir({directory,path:folder+'/'+value,recursive:true});}catch{}
   }
  }catch{}
 }
 function encode(bytes){
  let binary='';
  for(let offset=0;offset<bytes.length;offset+=8192)binary+=String.fromCharCode(...bytes.subarray(offset,offset+8192));
  return btoa(binary);
 }
 async function shareNative(file,name){
  const fs=plugins?.Filesystem,share=plugins?.Share;
  if(!fs||!share)throw Error('Izvoz na tej napravi ni na voljo.');
  const parent=folder+'/'+Date.now()+'-'+crypto.randomUUID();
  await cleanup();
  const data=encode(new Uint8Array(await file.arrayBuffer()));
  let path;
  try{
   path=parent+'/'+name;
   const result=await fs.writeFile({path,data,directory,recursive:true});
   const uri=String(result?.uri||'');
   if(!uri.startsWith('file://'))throw Error('Neveljavna začasna datoteka.');
   await share.share({title:name,files:[uri],dialogTitle:'Deli PDF'});
   // Retain briefly after OS hand-off: a receiving app may open the file later.
   // Startup/next export clears only our old temporary export folders.
  }catch(error){if(path)await fs.rmdir({directory,path:parent,recursive:true}).catch(()=>{});throw error;}
 }
 function show(file){
  const name=safeName(file.name);
  const dialog=document.createElement('dialog');
  const title=document.createElement('h2');title.textContent='PDF pripravljen: '+name;
  const status=document.createElement('p');status.setAttribute('role','status');
  const close=Object.assign(document.createElement('button'),{type:'button',className:'btn',textContent:'Zapri'});
  close.onclick=()=>dialog.close();
  dialog.append(title,status);
  let url;
  if(native){
   const share=Object.assign(document.createElement('button'),{type:'button',className:'btn primary',textContent:'Deli PDF …'});
   share.onclick=async()=>{if(share.disabled)return;share.disabled=true;
    try{await shareNative(file,name);status.textContent='PDF je predan sistemu za deljenje.';}
    catch(error){status.textContent=error.message||'Deljenje PDF ni uspelo.';}
    finally{share.disabled=false;}
   };
   dialog.append(share);
  }else{
   url=URL.createObjectURL(file);
   const download=Object.assign(document.createElement('a'),{href:url,download:name,className:'btn primary',textContent:'Prenesi PDF'});
   dialog.append(download);
  }
  dialog.append(close);
  dialog.addEventListener('close',()=>{if(url)URL.revokeObjectURL(url);dialog.remove();if(current===dialog)current=null;},{once:true});
  if(current)current.close();
  current=dialog;document.body.append(dialog);dialog.showModal();
 }
 function checkAndShow(file){
  if(file.size<500||file.size>20*1024*1024||file.type!=='application/pdf')throw Error('Neveljaven PDF ali več kot 20 MB.');
  show(file);
 }
 window.kamenMobilePdf=Object.freeze({
  openFile:checkAndShow,
  setRenderer(callback,htmlCallback){render=callback;renderHtml=htmlCallback;},
  async measurements(html,projectName){
   if(!renderHtml)throw Error('Priprava PDF še ni na voljo.');
   const doc=new DOMParser().parseFromString(html,'text/html');
   if(!doc.querySelector('.print-page'))throw Error('Najprej izberi predlogo in vnesi mere.');
   // The raster renderer uses screen media. Apply the print template's A4
   // margins explicitly and keep each template on a separate page.
   const style=doc.createElement('style');
   style.textContent='body{margin:0}.print-page{min-height:1122px;padding:13mm}';
   doc.head.append(style);
   const name=safeName('Izmere - '+projectName+'.pdf');
   const file=await renderHtml('<!doctype html>'+doc.documentElement.outerHTML,name);
   checkAndShow(file);
  },
  async document(type,id,draft){
   if(!render)throw Error('Priprava PDF še ni na voljo.');
   const file=await render(type+':'+id,{allowDraft:true,draft});
   checkAndShow(file);
  }
 });
 void cleanup();
})();
