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

contextBridge.exposeInMainWorld('zagDesktopNotifications',{
 cutoff:()=>ipcRenderer.invoke('zag-desktop-cutoff'),
 closedSupported:process.platform==='win32'&&process.argv.includes('--kz-scheduled-notices'),
 show:(scope,kind,id)=>ipcRenderer.invoke('zag-desktop-show',scope,kind,id),
 clear:scope=>ipcRenderer.invoke('zag-desktop-clear',scope),
 listen:listener=>{
  const forward=(_event,scope,kind,id)=>listener(scope,kind,id);
  ipcRenderer.on('zag-desktop-activate',forward);
  return ()=>ipcRenderer.removeListener('zag-desktop-activate',forward);
 }
});

contextBridge.exposeInMainWorld('zagDesktopMailLinks',{
 open:url=>{
  if(!navigator.userActivation?.isActive)return Promise.reject(Error('Povezavo odpri s klikom.'));
  return ipcRenderer.invoke('zag-mail-open-link',url);
 }
});
