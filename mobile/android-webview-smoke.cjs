const assert=require('node:assert/strict');
const {execFile}=require('node:child_process');
const {promisify}=require('node:util');
const exec=promisify(execFile);
const packageId='si.zagorc.kamenzagi.mobile.preview';
const SERIAL=process.env.ANDROID_SERIAL;
const title='Synthetic Android offline project';
const customer='Synthetic Android customer';
const password='synthetic-android-vault';

const adb=async(...args)=>(await exec('adb',['-s',SERIAL,...args],{timeout:15000,maxBuffer:16384})).stdout.trim();
async function until(task,label,limit=25000){
 const deadline=Date.now()+limit;
 let error;
 do{
  try{const result=await task();if(result)return result;}catch(e){error=e;}
  await new Promise(resolve=>setTimeout(resolve,300));
 }while(Date.now()<deadline);
 throw new Error('Timed out: '+label,{cause:error});
}
async function connect(){
 const pid=await until(async()=>{
  const text=await adb('shell','pidof',packageId);
  return /^\d+$/.test(text)?text:null;
 },'synthetic app process');
 const port=await until(async()=>{
  const text=await adb('forward','tcp:0','localabstract:webview_devtools_remote_'+pid);
  return /^\d+$/.test(text)?text:null;
 },'isolated WebView debugging port');
 try{
  const target=await until(async()=>{
   const pages=await (await fetch('http://127.0.0.1:'+port+'/json/list',{signal:AbortSignal.timeout(2000)})).json();
   return pages.find(page=>page.type==='page'&&page.url.startsWith('https://localhost/')&&page.webSocketDebuggerUrl);
  },'bundled preview WebView');
  const endpoint=new URL(target.webSocketDebuggerUrl);
  assert.match(endpoint.pathname,/^\/devtools\/page\/[A-Za-z0-9._:-]+$/);
  const ws=new WebSocket('ws://127.0.0.1:'+port+endpoint.pathname);
  await new Promise((resolve,reject)=>{
   const expire=setTimeout(()=>{ws.close();reject(Error('WebView socket did not open.'));},5000);
   ws.addEventListener('open',()=>{clearTimeout(expire);resolve();},{once:true});
   ws.addEventListener('error',()=>{clearTimeout(expire);reject(Error('WebView socket error.'));},{once:true});
  });
  let next=0;
  const pending=new Map();
  ws.addEventListener('message',ev=>{
   const data=JSON.parse(ev.data);
   const p=pending.get(data.id);
   if(p){pending.delete(data.id);p(data);}
  });
  return {
   evaluate(expression){
    const id=++next;
    return new Promise((resolve,reject)=>{
     const timer=setTimeout(()=>{pending.delete(id);reject(Error('WebView evaluation timed out.'));},5000);
     pending.set(id,p=>{
      clearTimeout(timer);
      if(p.error||p.result.exceptionDetails)reject(Error(p.error?.message||p.result.exceptionDetails.exception?.description||'WebView evaluation failed.'));
      else resolve(p.result.result.value);
     });
     ws.send(JSON.stringify({id,method:'Runtime.evaluate',params:{expression,awaitPromise:true,returnByValue:true}}));
    });
   },
   async close(){ws.close();await adb('forward','--remove','tcp:'+port);},
  };
 }catch(error){await adb('forward','--remove','tcp:'+port).catch(()=>{});throw error;}
}
async function unlock(view){
 await until(()=>view.evaluate(`document.documentElement.dataset.mobileOffline === 'bundled' && !!document.querySelector('dialog[open] input[type=password]')`),'secure native preview and vault dialog');
 await view.evaluate(`{
   const gate=document.querySelector('dialog[open]');
   gate.querySelector('input[type=password]').value=${JSON.stringify(password)};
   gate.querySelector('button').click();
   true;
 }`);
 await until(()=>view.evaluate(`typeof window.zagPreviewFlush === 'function' && !document.querySelector('dialog[open]')`),'unlocked encrypted native vault');
}
async function verifyOfflinePdf(view){
 const click=label=>view.evaluate(`(() => {
  const button=[...document.querySelectorAll('button')].find(el=>el.offsetWidth && el.textContent.trim().includes(${JSON.stringify(label)}));
  if(!button)throw Error('Missing fixture control');
  button.click();return true;
 })()`);
 await view.evaluate(`openProject(db.projects.find(p=>p.name===${JSON.stringify(title)}).id)`);
 await click('Mere');
 await click('Natisni izmere');
 await until(()=>view.evaluate(`!!document.querySelector('dialog[open] h2') && document.querySelector('dialog[open] h2').textContent.startsWith('PDF pripravljen')`),'offline measurement PDF');
 await click('Deli PDF');
 await until(async()=>{
  const resumed=await adb('shell','dumpsys activity activities | grep -E "topResumedActivity|mResumedActivity"');
  return /ChooserActivity/.test(resumed);
 },'Android system share sheet');
 const path=await adb('shell',`run-as ${packageId} find cache/kz-preview-pdf -type f`);
 assert.match(path,/^cache\/kz-preview-pdf\/\d{13}-[a-f0-9-]{36}\/Izmere - Synthetic Android offline project\.pdf$/);
 assert.equal(await adb('shell',`run-as ${packageId} head -c 5 '${path}'`),'%PDF-');
 assert.match(await adb('shell',`run-as ${packageId} tail -c 24 '${path}'`),/%%EOF/);
 // Cancel the chooser without choosing a destination.
 await adb('shell','input','keyevent','4');
 console.log('PASS: offline project PDF handed to the native Android system chooser; no recipient selected');
}
async function launch(){
 await adb('shell','am','start','-W','-n',packageId+'/.MainActivity');
 return connect();
}
async function run(){
 if(process.env.GITHUB_ACTIONS!=='true'||!/^emulator-\d+$/.test(SERIAL)||process.argv.length!==3)throw Error('Use an isolated CI emulator and synthetic APK.');
 assert.match(process.argv[2],/\.apk$/);
 await adb('install','-r',process.argv[2]);
 await adb('shell','cmd','connectivity','airplane-mode','enable');
 await adb('shell','svc','wifi','disable');
 let view;
 try{
  view=await launch();
  await unlock(view);
  await view.evaluate(`[...document.getElementById('app').querySelectorAll('button')].find(x=>x.textContent.includes('Nov projekt')).click()`);
  await until(()=>view.evaluate(`!!document.querySelector('#editor [name=name]')`),'real native project form');
  await view.evaluate(`{
   const editor=document.querySelector('#editor');
   editor.elements.name.value=${JSON.stringify(title)};
   editor.elements.clientName.value=${JSON.stringify(customer)};
   [...editor.querySelectorAll('button')].find(el=>el.textContent==='PRAZEN LIST').click();
   const description=editor.querySelector('.measurement-editor textarea');
   description.value='Synthetic test measurement';
   description.dispatchEvent(new Event('input',{bubbles:true}));
   editor.querySelector('button[type=submit]').click();
   true;
  }`);
  await until(()=>view.evaluate(`db.projects.some(x=>x.name===${JSON.stringify(title)})`),'synthetic project from native form');
  await view.evaluate('window.zagPreviewFlush()');
  await view.close();view=null;
  await adb('shell','am','force-stop',packageId);
  view=await launch();
  await unlock(view);
  const saved=await view.evaluate(`(()=>{const project=db.projects.find(x=>x.name===${JSON.stringify(title)});return {client:db.clients.find(x=>x.id===project?.client)?.name,storage:Object.keys(localStorage),cloud:typeof window.zagPreviewCloudRead};})()`);
  assert.deepEqual(saved,{client:customer,storage:[],cloud:'undefined'});
  console.log('PASS: Android WebView cold start, actual project form and encrypted offline data after force-stop');
  await verifyOfflinePdf(view);
 }finally{await view?.close();}
}
run().catch(error=>{console.error(error);process.exitCode=1;});
