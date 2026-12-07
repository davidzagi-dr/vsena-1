const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('zagGoogleDesktop',{
 begin:()=>ipcRenderer.invoke('zag-google-begin'),
 complete:url=>ipcRenderer.invoke('zag-google-complete',url),
 cancel:()=>ipcRenderer.invoke('zag-google-cancel')
});
