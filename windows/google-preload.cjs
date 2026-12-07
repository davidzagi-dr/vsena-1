const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('zagGoogleDesktop',{
 begin:()=>ipcRenderer.invoke('zag-google-begin'),
 complete:url=>ipcRenderer.invoke('zag-google-complete',url),
 cancel:()=>ipcRenderer.invoke('zag-google-cancel')
});
contextBridge.exposeInMainWorld('zagGoogleServices',{
 request:(service,body,token)=>ipcRenderer.invoke('zag-google-service',service,body,token),
 connectGmail:token=>ipcRenderer.invoke('zag-google-connect-gmail',token)
});
