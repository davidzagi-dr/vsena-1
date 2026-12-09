// Copied only into the unsigned simulator CI bundle. No production service or data.
(async()=>{
 const report='kz-ios-simulator-smoke.json';
 const title='Synthetic iOS offline project';
 const client='Synthetic iOS client';
 const password='synthetic-ios-vault-password';
 const photoName='synthetic-ios.png';
 const photoText='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a0ioAAAAASUVORK5CYII=';
 const photoBytes=Uint8Array.from(atob(photoText),x=>x.charCodeAt(0));
 let stage='native boot';
 let fs;
 function check(condition,message){if(!condition)throw Error(message);}
 async function waitFor(fn,label,ms=12000){
  for(const end=Date.now()+ms;Date.now()<end;){
   const value=fn();if(value)return value;
   await new Promise(resolve=>setTimeout(resolve,80));
  }
  throw Error('Timed out: '+label);
 }
 function record(result){
  return fs.writeFile({path:report,directory:'CACHE',encoding:'utf8',data:JSON.stringify(result)});
 }
 function click(label,root=document){
  const button=[...root.querySelectorAll('button')].find(x=>x.offsetWidth&&x.textContent.trim()===label);
  check(button,'Missing: '+label);
  button.click();
 }
 try{
  check(window.Capacitor?.isNativePlatform?.()&&window.Capacitor.getPlatform()==='ios','Actual Capacitor iOS WebView required');
  check(location.protocol==='capacitor:'&&location.hostname==='localhost','Bundled local origin required');
  fs=window.Capacitor.Plugins.Filesystem;
  stage='secure storage';
  const mode=await waitFor(()=>document.documentElement.dataset.mobileOffline,'mobile runtime');
  check(mode==='bundled','Secure storage unavailable: '+mode);
  const csp=document.querySelector('meta[http-equiv="Content-Security-Policy"]')?.content;
  check(csp?.includes("connect-src 'self';")&&typeof window.zagPreviewCloudRead==='undefined','Network must be disabled');
  const gate=await waitFor(()=>document.querySelector('dialog[open] input[type=password]')?.form,'local vault');
  gate.querySelector('input[type=password]').value=password;
  gate.requestSubmit();
  await waitFor(()=>typeof window.zagPreviewFlush==='function'&&!document.querySelector('dialog[open]'),'unlocked local vault');
  check(localStorage.length===0,'Plaintext localStorage is not empty');
  if(!db.projects.some(x=>x.name===title)){
   stage='offline project form';
   const newProject=[...document.querySelectorAll('#app button')].find(b=>b.textContent.includes('Nov projekt'));
   check(newProject,'Missing project entry');
   newProject.click();
   const form=await waitFor(()=>document.querySelector('#editor [name=name]')?.form,'project editor');
   form.elements.name.value=title;
   form.elements.clientName.value=client;
   click('PRAZEN LIST',form);
   const description=await waitFor(()=>form.querySelector('.measurement-editor textarea'),'project measurement');
   description.value='Synthetic iOS measurement';
   description.dispatchEvent(new Event('input',{bubbles:true}));
   form.requestSubmit();
   const project=await waitFor(()=>db.projects.find(x=>x.name===title),'new project');
   stage='photo through file input';
   openProject(project.id);
   click('Fotografije projekta');
   const field=await waitFor(()=>document.querySelector('input[capture=environment]'),'photo input');
   const transfer=new DataTransfer();
   transfer.items.add(new File([photoBytes],photoName,{type:'image/png'}));
   field.files=transfer.files;
   field.dispatchEvent(new Event('change',{bubbles:true}));
   await waitFor(()=>[...document.images].find(img=>img.alt===photoName),'stored photo');
   await window.zagPreviewFlush();
   await record({phase:'saved',native:true,network:'local-only',plaintextEntries:localStorage.length});
  }else{
   stage='verify project and photo after termination';
   const project=db.projects.find(x=>x.name===title);
   check(db.clients.find(x=>x.id===project.client)?.name===client,'Restored client mismatch');
   const files=await window.zagPreviewPhotoList(project.id);
   check(files.length===1&&files[0].name===photoName,'Restored photo mismatch');
   const saved=new Uint8Array(await files[0].blob.arrayBuffer());
   check(saved.length===photoBytes.length&&saved.every((x,i)=>x===photoBytes[i]),'Restored photo bytes mismatch');
   stage='offline PDF';
   openProject(project.id);
   click('Mere');
   const print=[...document.querySelectorAll('#app button')].find(b=>b.offsetWidth&&b.textContent.includes('Natisni izmere'));
   check(print,'Missing measurement PDF button');
   print.click();
   const heading=await waitFor(()=>[...document.querySelectorAll('dialog[open] h2')]
     .find(h=>h.textContent.startsWith('PDF pripravljen: Izmere - '+title)), 'prepared Measurement PDF', 50000);
   check(heading.closest('dialog').textContent.includes('Deli PDF'),'Native PDF action unavailable');
   await record({phase:'restored',native:true,network:'local-only',plaintextEntries:localStorage.length,photoBytes:saved.length,pdfReady:true});
  }
 }catch(error){
  if(fs)await record({phase:'failed',stage,message:String(error?.message||error).slice(0,200)}).catch(()=>{});
 }
})();
