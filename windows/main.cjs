const {app,BrowserWindow,protocol,net}=require("electron");
const path=require("node:path");
const {pathToFileURL}=require("node:url");
protocol.registerSchemesAsPrivileged([{scheme:"kamenzagi-dev",privileges:{standard:true,secure:true,supportFetchAPI:true,codeCache:true}}]);
app.whenReady().then(()=>{
 protocol.handle("kamenzagi-dev",request=>{
  const u=new URL(request.url);
  const name=u.pathname.slice(1);
  if(u.hostname!=="local"||request.method!=="GET"||!/^offline-[a-z-]+\.(mjs|html)$/.test(name)||name.endsWith(".test.mjs"))return new Response("Not found",{status:404});
  return net.fetch(pathToFileURL(path.join(__dirname,name)).href);
 });
 const win=new BrowserWindow({width:1280,height:850,minWidth:800,minHeight:600,webPreferences:{nodeIntegration:false,contextIsolation:true,sandbox:true,webSecurity:true}});
 win.webContents.setWindowOpenHandler(()=>({action:"deny"}));
 win.webContents.on("will-navigate",(event,target)=>{if(target!=="kamenzagi-dev://local/offline-demo.html")event.preventDefault();});
 win.loadURL("kamenzagi-dev://local/offline-demo.html");
});
app.on("window-all-closed",()=>app.quit());
