const {app,BrowserWindow,protocol,net,session,ipcMain,shell}=require("electron");
const path=require("node:path");
const fs=require("node:fs/promises");
const mime={".html":"text/html; charset=utf-8",".mjs":"text/javascript; charset=utf-8",".js":"text/javascript; charset=utf-8",".jpg":"image/jpeg",".webmanifest":"application/manifest+json"};
async function serve(file){try{return new Response(await fs.readFile(file),{headers:{"Content-Type":mime[path.extname(file)]||"application/octet-stream"}});}catch{return new Response("Not found",{status:404});}}
protocol.registerSchemesAsPrivileged([{scheme:"kamenzagi-dev",privileges:{standard:true,secure:true,supportFetchAPI:true,codeCache:true}}]);
app.whenReady().then(()=>{
 const cloudWrite=process.argv.includes("--cloud-write-test");
 const cloud=cloudWrite||process.argv.includes("--cloud-preview");
 const preview=!cloud&&process.argv.includes("--business-preview");
 const connected=!cloud&&!preview&&!process.argv.includes("--offline-demo");
 const ses=session.fromPartition(connected?"persist:business-cloud-test-isolated":cloudWrite?"persist:cloud-write-isolated":cloud?"persist:cloud-read-isolated":preview?"persist:business-preview-isolated":"persist:offline-development");
 ses.webRequest.onBeforeRequest((details,callback)=>callback({cancel:!details.url.startsWith("kamenzagi-dev://local/")&&!details.url.startsWith("data:")&&!details.url.startsWith("blob:kamenzagi-dev://local/")&&!((cloud||connected)&&details.url.startsWith("https://hxvwahlwcyztwzomfupy.supabase.co/"))}));
 ses.setPermissionRequestHandler((_wc,_permission,callback)=>callback(false));
 ses.protocol.handle("kamenzagi-dev",request=>{
  const u=new URL(request.url);
  const name=u.pathname.slice(1);
  if((connected||preview||(cloud&&name==="vendor/supabase.js")) && u.hostname==="local" && request.method==="GET" && ["index.html","connected-test.html","iskanje.js","obvestila.js","kamen.webmanifest","logo kam.jpg","vendor/qrcode.js","vendor/supabase.js"].includes(decodeURIComponent(name))) {
   const base=app.isPackaged?path.join(process.resourcesPath,"business-preview"):path.join(__dirname,"generated-business-preview");
   return serve(path.join(base,decodeURIComponent(name)));
  }
  if(u.hostname!=="local"||request.method!=="GET"||!/^offline-[a-z-]+\.(mjs|html)$/.test(name)||name.endsWith(".test.mjs"))return new Response("Not found",{status:404});
  return serve(path.join(__dirname,name));
 });
 if(preview)ses.clearStorageData({storages:["localstorage","serviceworkers","cachestorage"]}).then(()=>openWindow());else openWindow();
 function openWindow(){
 let oauth=null;
 const win=new BrowserWindow({width:1280,height:850,minWidth:800,minHeight:600,webPreferences:{session:ses,nodeIntegration:false,contextIsolation:true,sandbox:true,webSecurity:true,...(connected?{preload:path.join(__dirname,"google-preload.cjs")}:{})}});
 win.webContents.setWindowOpenHandler(({url})=>((preview||connected)&&url==="about:blank")?{action:"allow",overrideBrowserWindowOptions:{parent:win,width:900,height:1000,webPreferences:{session:ses,nodeIntegration:false,contextIsolation:true,sandbox:true,webSecurity:true}}}:{action:"deny"});
 win.webContents.on("did-create-window",child=>{
  child.webContents.setWindowOpenHandler(()=>({action:"deny"}));
  child.webContents.on("will-navigate",event=>event.preventDefault());
  child.webContents.on("will-redirect",event=>event.preventDefault());
 });
 const entry=connected?"kamenzagi-dev://local/connected-test.html":cloudWrite?"kamenzagi-dev://local/offline-cloud.html?workspace=windows-test":cloud?"kamenzagi-dev://local/offline-cloud.html":preview?"kamenzagi-dev://local/index.html":"kamenzagi-dev://local/offline-demo.html";
 win.webContents.on("will-navigate",(event,target)=>{if(target!==entry)event.preventDefault();});
 let closing=false,allowClose=false;
 if(preview||cloudWrite||connected)win.on("close",event=>{
  if(allowClose)return;
  event.preventDefault();if(closing)return;closing=true;
  win.webContents.executeJavaScript("typeof window.zagPreviewFlush === 'function' ? window.zagPreviewFlush().then(()=>true) : true").then(ok=>{if(ok){allowClose=true;win.close();}}).catch(()=>{require("electron").dialog.showMessageBox(win,{type:"error",message:"Shranjevanje ni uspelo. Program ostaja odprt."});}).finally(()=>{closing=false;});
 });
 if(connected){
 const verify=e=>{if(e.sender!==win.webContents||e.senderFrame!==win.webContents.mainFrame||e.senderFrame.url!==entry)throw Error('Invalid OAuth sender');};
 ipcMain.handle('zag-google-begin',async e=>{verify(e);if(oauth)throw Error('Prijava že poteka.');oauth=await require('./google-loopback.cjs').openGoogleLoopback();return oauth.redirectTo;});
 ipcMain.handle('zag-google-complete',async(e,url)=>{verify(e);const flow=oauth;if(!flow)throw Error('Prijava ni začeta.');try{const u=new URL(url);if(u.origin!=='https://hxvwahlwcyztwzomfupy.supabase.co'||u.pathname!=='/auth/v1/authorize'||u.searchParams.get('provider')!=='google'||u.username||u.password||u.hash||u.searchParams.getAll('redirect_to').length!==1||u.searchParams.get('redirect_to')!==flow.redirectTo||u.searchParams.get('code_challenge_method')?.toLowerCase()!=='s256'||!/^[A-Za-z0-9_-]{43}$/.test(u.searchParams.get('code_challenge')||''))throw Error('Neveljaven naslov prijave.');await shell.openExternal(u.href);return await flow.result;}finally{flow.close();oauth=null;}});
 ipcMain.handle('zag-google-cancel',e=>{verify(e);oauth?.close();oauth=null;});
 win.on('closed',()=>{oauth?.close();for(const name of ['begin','complete','cancel'])ipcMain.removeHandler('zag-google-'+name);});
 }
 win.loadURL(entry);
 }
});
app.on("window-all-closed",()=>app.quit());
