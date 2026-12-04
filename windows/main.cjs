const {app,BrowserWindow,shell}=require("electron");
const origin="https://davidzagi-dr.github.io";
const url=origin+"/vsena-1/";
function allowed(value){try{const u=new URL(value);return u.origin===origin&&u.pathname.startsWith("/vsena-1/");}catch{return false;}}
app.whenReady().then(()=>{
 const win=new BrowserWindow({width:1280,height:850,minWidth:800,minHeight:600,webPreferences:{nodeIntegration:false,contextIsolation:true,sandbox:true,webSecurity:true}});
 win.webContents.setWindowOpenHandler(({url})=>{if(/^https:\/\//i.test(url))shell.openExternal(url);return {action:"deny"};});
 win.webContents.on("will-navigate",(event,target)=>{if(!allowed(target)){event.preventDefault();if(/^https:\/\//i.test(target))shell.openExternal(target);}});
 win.loadURL(url);
});
app.on("window-all-closed",()=>app.quit());
