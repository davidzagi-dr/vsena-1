const {app,BrowserWindow,protocol,net,session,ipcMain,shell,dialog,Notification,Tray,Menu}=require("electron");
const path=require("node:path");
const fs=require("node:fs/promises");
let updateShutdown=Promise.resolve();
const mime={".html":"text/html; charset=utf-8",".mjs":"text/javascript; charset=utf-8",".js":"text/javascript; charset=utf-8",".jpg":"image/jpeg",".webmanifest":"application/manifest+json"};
async function serve(file){try{return new Response(await fs.readFile(file),{headers:{"Content-Type":mime[path.extname(file)]||"application/octet-stream"}});}catch{return new Response("Not found",{status:404});}}
protocol.registerSchemesAsPrivileged([{scheme:"kamenzagi-dev",privileges:{standard:true,secure:true,supportFetchAPI:true,codeCache:true}}]);
app.whenReady().then(async()=>{
 if(process.platform==='win32')app.setAppUserModelId('si.zagorc.kamenzagi.dev');
 const cloudWrite=process.argv.includes("--cloud-write-test");
 const cloud=cloudWrite||process.argv.includes("--cloud-preview");
 const explicitPreview=!cloud&&process.argv.includes("--business-preview");
 const candidate=!cloud&&!explicitPreview&&!process.argv.includes("--offline-demo");
 const base=app.isPackaged?path.join(process.resourcesPath,"business-preview"):path.join(__dirname,"generated-business-preview");
 const {resolveGoogleBuildRecord}=require('./offline-google-build-config.mjs');
 // Validate a packaged launch before choosing its route. Default installers
 // open only the offline demo; explicitly isolated builds retain login.
 const build=(cloud||candidate)?resolveGoogleBuildRecord(JSON.parse(await fs.readFile(path.join(base,'google-build.json'),'utf8'))):null;
 if(cloud&&build.record.kind==='isolated') throw Error('V ločenem paketu uporabi običajni zagon.');
 const defaultPackaged=app.isPackaged&&candidate&&build?.record.kind==='default'&&!process.argv.includes('--business-cloud-test');
 // A business shortcut never starts a demo or opens its local storage.
 if(process.argv.includes('--business-live')){
  if(!defaultPackaged||process.platform!=='win32')throw Error('Poslovna bližnjica ni na voljo v tem paketu.');
  await require('./business-window.cjs').openBusiness('home',url=>shell.openExternal(url));
  app.quit();
  return;
 }
 const preview=explicitPreview||defaultPackaged;
 const connected=candidate&&!preview;
 // Development and legacy probe builds must never reach the production DB.
 const origin=build?.record.kind==='isolated'?build.backend.origin:null;
 const partition=connected&&build.record.kind==='isolated'?'persist:business-'+build.backend.storageNamespace.replace(':','-'):
  connected?'persist:business-cloud-test-isolated':cloudWrite?'persist:cloud-write-isolated':cloud?'persist:cloud-read-isolated':preview?'persist:business-preview-isolated':'persist:offline-development';
 const ses=session.fromPartition(partition);
 ses.webRequest.onBeforeRequest((details,callback)=>callback({cancel:!details.url.startsWith("kamenzagi-dev://local/")&&!details.url.startsWith("data:")&&!details.url.startsWith("blob:kamenzagi-dev://local/")&&!(origin&&new URL(details.url).origin===origin)}));
 ses.setPermissionRequestHandler((_wc,_permission,callback)=>callback(false));
 ses.protocol.handle("kamenzagi-dev",request=>{
  const u=new URL(request.url);
  const name=u.pathname.slice(1);
  if((connected||preview||(cloud&&name==="vendor/supabase.js")) && u.hostname==="local" && request.method==="GET" && ["index.html","connected-test.html","offline-notification-rules.mjs","iskanje.js","obvestila.js","uporabniki.js","mail-links.js","kamen.webmanifest","logo kam.jpg","vendor/qrcode.js","vendor/supabase.js","vendor/html2canvas.js","vendor/jspdf.js"].includes(decodeURIComponent(name))) {
   return serve(path.join(base,decodeURIComponent(name)));
  }
  if(u.hostname!=="local"||request.method!=="GET"||!/^offline-[a-z-]+\.(mjs|html)$/.test(name)||name.endsWith(".test.mjs"))return new Response("Not found",{status:404});
  return serve(path.join(__dirname,name));
 });
 if(preview)ses.clearStorageData({storages:["localstorage","serviceworkers","cachestorage"]}).then(()=>openWindow());else openWindow();
 function openWindow(){
 let oauth=null;
 const canSchedule=connected&&app.isPackaged&&process.platform==='win32';
 const marker=path.join(app.getPath('userData'),'scheduled-notices.flag');
 const schedule=canSchedule?require('./desktop-schedule.cjs').scheduleLifecycle(marker):null;
 let takeoverFailed=false;
 async function takeOverReminders(){
  if(!schedule)return Date.now();
  try{
   const cutoff=await schedule.takeover();
   takeoverFailed=false;
   return cutoff;
  }catch{
   takeoverFailed=true;
   dialog.showErrorBox('kamenZAGI','Prejšnjih načrtovanih opomnikov ni bilo mogoče preklicati. Morda se še prikažejo.');
   return Date.now();
  }
 }
 const win=new BrowserWindow({width:1280,height:850,minWidth:800,minHeight:600,webPreferences:{additionalArguments:canSchedule?['--kz-scheduled-notices']:[],session:ses,nodeIntegration:false,contextIsolation:true,sandbox:true,webSecurity:true,...(connected?{preload:path.join(__dirname,"google-preload.cjs")}:{})}});
 win.webContents.setWindowOpenHandler(({url})=>((preview||connected)&&url==="about:blank")?{action:"allow",overrideBrowserWindowOptions:{parent:win,width:900,height:1000,webPreferences:{session:ses,nodeIntegration:false,contextIsolation:true,sandbox:true,webSecurity:true}}}:{action:"deny"});
 win.webContents.on("did-create-window",child=>{
  child.webContents.setWindowOpenHandler(()=>({action:"deny"}));
  child.webContents.on("will-navigate",event=>event.preventDefault());
  child.webContents.on("will-redirect",event=>event.preventDefault());
 });
 const entry=connected?"kamenzagi-dev://local/connected-test.html":cloudWrite?"kamenzagi-dev://local/offline-cloud.html?workspace=windows-test":cloud?"kamenzagi-dev://local/offline-cloud.html":preview?"kamenzagi-dev://local/index.html"+(defaultPackaged?"?preview=offline":""):"kamenzagi-dev://local/offline-demo.html";
 win.webContents.on("will-navigate",(event,target)=>{if(target!==entry)event.preventDefault();});
 async function scheduleExit(){
  if(!canSchedule)return true;
  const frame=win.webContents.mainFrame;
  if(frame.url!==entry)return true;
  try{
   if(takeoverFailed)await schedule.takeover();
   const rows=await frame.executeJavaScript("typeof window.zagPlanExit==='function'?window.zagPlanExit():[]");
   if(!rows?.length)return true;
   win.setEnabled(false);
   await schedule.submit(rows);
   if(win.webContents.mainFrame!==frame||frame.url!==entry)throw Error('Seja se je spremenila.');
   await frame.executeJavaScript('window.zagConfirmExit()');
   return true;
  }catch{
   if(!win.isDestroyed()){win.setEnabled(true);win.show();}
   await schedule.takeover().catch(()=>{});
   const answer=await dialog.showMessageBox(win,{type:'warning',message:'Windows ni potrdil opomnikov po zaprtju. Preveri dovoljenja za obvestila.',buttons:['Ostani v aplikaciji','Zapri brez potrditve'],defaultId:0,cancelId:0});
   return answer.response===1;
  }
 }
 let closing=false,allowClose=false,chooseUpdate=async()=>null;
 async function finishClose(){
  const install=await chooseUpdate();
  if(!await scheduleExit())return;
  if(install){
   try{await install();}
   catch(error){
    if(win.isDestroyed())return;
    if(canSchedule)await schedule.takeover().catch(()=>{});
    win.setEnabled(true);win.show();
    await dialog.showMessageBox(win,{type:'warning',message:'Posodobitev se ni začela.',detail:'Preveri prijavo in zaključi odprto urejanje. Za izhod brez posodobitve izberi »Pozneje«. '+error.message});
    return;
   }
  }
  allowClose=true;win.close();
 }
 if(preview||cloudWrite||connected)win.on("close",event=>{
  if(allowClose)return;
  event.preventDefault();if(closing)return;closing=true;
  win.webContents.executeJavaScript("typeof window.zagPreviewFlush === 'function' ? window.zagPreviewFlush().then(()=>true) : true").then(async ok=>{if(ok)await finishClose();}).catch(()=>{require("electron").dialog.showMessageBox(win,{type:"error",message:"Shranjevanje ni uspelo. Program ostaja odprt."});}).finally(()=>{closing=false;});
 });
 if(connected){
 if(build.record.kind==='isolated'){
  const {desktopUpdateQuiesce}=require('./desktop-update-window.cjs');
  Object.defineProperty(win,'kamenPrepareUpdateForIsolation',{value:desktopUpdateQuiesce(win)});
 }
 const verify=e=>{if(e.sender!==win.webContents||e.senderFrame!==win.webContents.mainFrame||e.senderFrame.url!==entry)throw Error('Invalid OAuth sender');};
 const {desktopNotificationWindow,backgroundNotificationWindow}=require('./desktop-notifications.cjs');
 const background=backgroundNotificationWindow(win);
 let tray=null,updateMonitor=null,updateTimer=null,updateStart=null;
 let installer=null;
 let recovery=null;
 async function verifyUpdateProfile(){
   const held=await win.kamenPrepareUpdateForIsolation();
   try{return await held.flush();}finally{await held.release();}
 }
 function recoverUpdate(){
  if(!recovery)recovery=installer.recover({verifyReady:verifyUpdateProfile}).finally(()=>{recovery=null;});
  return recovery;
 }
 chooseUpdate=async()=>{
  const selected=updateMonitor?.available();
  if(!selected||!installer||oauth||win.webContents.mainFrame.url!==entry)return null;
  const answer=await dialog.showMessageBox(win,{type:'question',buttons:['Namesti ob izhodu','Pozneje'],
   defaultId:1,cancelId:1,message:'Namestim preverjeno različico '+selected.version+'?',
   detail:'Program se bo zaprl. Po končani namestitvi znova odpri kamenZAGI in odkleni profil.'});
  if(answer.response!==0)return null;
  return async()=>{
   const state=await recoverUpdate();
   if(state==='old-version-retained'||state==='recovery-needed')throw Error('Prejšnja nadgradnja ni potrjena.');
   await updateMonitor.install(selected,installer);
  };
 };
 const checkDesktopUpdate=async(manual=false)=>{
  if(!updateMonitor||win.isDestroyed()||closing)return;
  try{
   const state=await recoverUpdate();
   if(state==='old-version-retained'&&manual){
    const retry=await installer.acknowledgeRetained({verifyReady:verifyUpdateProfile,confirm:async version=>{
     const answer=await dialog.showMessageBox(win,{type:'warning',message:'Še vedno je nameščena prejšnja različica.',
      detail:'Če je namestitveni program že končal, lahko znova preveriš posodobitev '+version+'.',
      buttons:['Prekliči','Namestitev je končana, preveri znova'],defaultId:0,cancelId:0});
     return answer.response===1;
    }});
    if(!retry)return;
   }else if(state==='old-version-retained'||state==='recovery-needed'){
    if(manual)await dialog.showMessageBox(win,{type:'warning',message:'Prejšnja namestitev ni potrjena. Preveri nameščeno različico in odklep profila.'});
    return;
   }
   if(closing||win.isDestroyed())return;
   const result=await updateMonitor.poll();
   if(win.isDestroyed())return;
   if(manual)await dialog.showMessageBox(win,{type:'info',message:result?'Preverjena posodobitev '+result.version+' je pripravljena. Ob zapiranju izberi »Namesti ob izhodu«.':'Nove posodobitve ni.'});
   else if(result?.newlyPrepared&&Notification.isSupported()){
    const n=new Notification({title:'kamenZAGI – posodobitev',body:'Preverjena različica '+result.version+' je pripravljena.'});
    n.show();
   }
  }catch(error){
   if(manual&&!win.isDestroyed())await dialog.showMessageBox(win,{type:'warning',message:'Posodobitve ni bilo mogoče varno pripraviti. Trenutna različica ostaja nespremenjena.'});
   else console.warn('Posodobitve:',error.message);
  }
 };
 if(process.platform==='win32'&&app.isPackaged){
  // The tray is opt-in by action: closing the window still exits normally.
  // Never start the program in the background or retain a session on exit.
  void app.getFileIcon(process.execPath,{size:'small'}).then(async icon=>{
   if(win.isDestroyed())return;
   if(build.record.kind==='isolated'){
    // This file is generated only for an explicitly configured isolated build.
    // Missing or invalid trust configuration never causes a network request.
    try{
     const raw=await fs.readFile(path.join(base,'desktop-update.json'),'utf8');
     const {updateBuildConfig,createUpdateMonitor}=require('./desktop-update-verifier.cjs');
     const config=updateBuildConfig(raw,{isolated:true,version:app.getVersion(),arch:process.arch});
     const {createUpdateInstaller,updateJournal,launchWindowsUpdate}=require('./desktop-update-install.cjs');
     installer=createUpdateInstaller({version:app.getVersion(),journal:updateJournal(app.getPath('userData')),
      publisherPins:config.publisherPins,quiesce:win.kamenPrepareUpdateForIsolation,launchInstaller:launchWindowsUpdate});
     updateMonitor=createUpdateMonitor(config.policy,{publisherPins:config.publisherPins});
    }catch(error){if(error.code!=='ENOENT')console.warn('Posodobitve niso omogočene:',error.message);}
   }
   if(win.isDestroyed()){await updateMonitor?.close();return;}
   tray=new Tray(icon);
   tray.setToolTip('kamenZAGI – odpri ali skrij aplikacijo');
   tray.setContextMenu(Menu.buildFromTemplate([
    {label:'Odpri kamenZAGI',click:()=>background.restore()},
    {label:'Skrij v sistemsko vrstico (obvestila ostanejo aktivna)',click:()=>background.hide()},
    ...(updateMonitor?[{label:'Preveri posodobitve',click:()=>{background.restore();void checkDesktopUpdate(true);}}]:[]),
    {type:'separator'},
    {label:'Zapri program',click:()=>background.quit()},
   ]));
   tray.on('double-click',()=>background.restore());
   if(updateMonitor){
    updateStart=setTimeout(()=>void checkDesktopUpdate(),30000);
    updateTimer=setInterval(()=>void checkDesktopUpdate(),6*60*60*1000);
   }
  }).catch(error=>{tray?.destroy();tray=null;console.warn('Sistemska vrstica:',error.message);});
 }
 const notices=desktopNotificationWindow({create:opts=>new Notification(opts),supported:()=>Notification.isSupported(),
  activate:(scope,kind,id)=>{
   if(win.isDestroyed())return;
   background.restore();win.webContents.send('zag-desktop-activate',scope,kind,id);
  }});
 win.webContents.on('did-start-navigation',()=>notices.clear());
 win.webContents.on('render-process-gone',()=>notices.clear());
 ipcMain.handle('zag-desktop-cutoff',event=>{verify(event);return takeOverReminders();});
 ipcMain.handle('zag-desktop-show',(event,scope,kind,id)=>{verify(event);return notices.show(scope,kind,id);});
 ipcMain.handle('zag-desktop-clear',(event,scope)=>{verify(event);if(typeof scope==='string')notices.clear(scope);});
 const {mailboxExternalUrl}=require('./mail-external-link.cjs');
 ipcMain.handle('zag-mail-open-link',async(event,raw)=>{
  verify(event);
  if(!origin)throw Error('Pošta zahteva ločen razvojni paket.');
  await shell.openExternal(mailboxExternalUrl(raw));
 });
 const {callGoogleService}=require('./google-service.cjs');
 const requestGoogle=(service,body,token)=>{
  if(!origin)throw Error('Google storitve zahtevajo ločen razvojni paket.');
  return callGoogleService(service,body,token,globalThis.fetch,origin);
 };
 ipcMain.handle('zag-google-service',(event,service,body,token)=>{
  verify(event);
  return requestGoogle(service,body,token);
 });
 ipcMain.handle('zag-google-connect-gmail',async(event,token)=>{
  verify(event);
  const result=await requestGoogle('gmail-api',{action:'connect'},token);
  const url=new URL(result.authorizationUrl);
  if(url.origin!=='https://accounts.google.com'||url.pathname!=='/o/oauth2/v2/auth'||url.username||url.password)throw Error('Neveljaven naslov Google.');
  await shell.openExternal(url.href);
 });
 ipcMain.handle('zag-google-begin',async event=>{
  verify(event);
  if(oauth)throw Error('Prijava že poteka.');
  const opening=require('./google-loopback.cjs').openGoogleLoopback();
  oauth=opening;
  try{
   const flow=await opening;
   if(oauth!==opening){flow.close();throw Error('Google prijava preklicana.');}
   void flow.result.finally(()=>{if(oauth===opening)oauth=null;}).catch(()=>{});
   return flow.redirectTo;
  }catch(error){if(oauth===opening)oauth=null;throw error;}
 });
 ipcMain.handle('zag-google-complete',async(event,url)=>{
  verify(event);
  const opening=oauth;
  if(!opening)throw Error('Prijava ni začeta.');
  const flow=await opening;
  try{
   const target=new URL(url), params=target.searchParams;
   if(!origin||target.origin!==origin||target.pathname!=='/auth/v1/authorize'||
      target.username||target.password||target.hash||params.get('provider')!=='google'||
      params.getAll('redirect_to').length!==1||params.get('redirect_to')!==flow.redirectTo||
      params.get('code_challenge_method')?.toLowerCase()!=='s256'||!/^[A-Za-z0-9_-]{43}$/.test(params.get('code_challenge')||''))throw Error('Neveljaven naslov prijave.');
   await shell.openExternal(target.href);
   return await flow.result;
  }finally{flow.close();if(oauth===opening)oauth=null;}
 });
 function cancelOAuth(){const opening=oauth;oauth=null;return opening?.then(flow=>flow.close());}
 ipcMain.handle('zag-google-cancel',event=>{verify(event);return cancelOAuth();});
 win.on('closed',()=>{
  void cancelOAuth()?.catch(()=>{});
  notices.clear();
  tray?.destroy();tray=null;
  clearTimeout(updateStart);clearInterval(updateTimer);updateShutdown=updateMonitor?.close().catch(()=>{})??Promise.resolve();
  ipcMain.removeHandler('zag-mail-open-link');
  for(const name of ['show','clear','cutoff'])ipcMain.removeHandler('zag-desktop-'+name);
  for(const name of ['begin','complete','cancel','service','connect-gmail'])ipcMain.removeHandler('zag-google-'+name);
 });
 }
 if(defaultPackaged&&process.platform==="win32")require("./business-window.cjs").businessMenu({Menu,shell,dialog},win);
 void win.loadURL(entry);
 }
}).catch(error=>{
 console.error('kamenZAGI startup:',error.message);
 dialog.showErrorBox('kamenZAGI – zagon ni uspel', error.message);
 app.quit();
});
app.on("window-all-closed",()=>{void updateShutdown.finally(()=>app.quit());});
