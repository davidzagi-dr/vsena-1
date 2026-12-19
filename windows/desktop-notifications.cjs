const titles=Object.freeze({
 project:'Prihajajoči projekt',deadline:'Rok izdelave',task:'Koledarsko opravilo',important:'Pomembno opravilo',
 invoice:'Zapadel neplačan račun',backup:'Neuspešna varnostna kopija',test:'Preizkus obvestil kamenZAGI',
});
const scopeOK=scope=>typeof scope==='string'&&/^[a-f0-9-]{36}$/.test(scope);
function desktopNotificationWindow({create,supported,activate}){
 const live=new Map();
 function clear(scope){
  if(scope!==undefined&&!scopeOK(scope))return;
  for(const [notice,token] of live)if(scope===undefined||token===scope){
   live.delete(notice);
   try{notice.close();}catch{}
  }
 }
 return {
  clear,
  async show(scope,kind,id){
   if(!scopeOK(scope)||typeof kind!=='string'||!Object.hasOwn(titles,kind)||typeof id!=='string'||
      !(kind==='test'?id==='':/^[a-z0-9_-]{1,128}$/i.test(id))||!supported()||live.size>=20)return false;
   let notice;
   try{notice=create({title:titles[kind],body:'Odpri zapis v aplikaciji kamenZAGI.'});}catch{return false;}
   live.set(notice,scope);
   const remove=()=>live.delete(notice);
   notice.once('click',()=>{if(remove())activate(scope,kind,id);});
   notice.once('close',remove);
   return await new Promise(resolve=>{
    let timer=setTimeout(()=>{if(remove())try{notice.close();}catch{}resolve(false);},5000);
    const finish=accepted=>{clearTimeout(timer);timer=null;resolve(accepted);};
    notice.once('show',()=>finish(live.has(notice)));
    notice.once('failed',()=>{remove();finish(false);});
    notice.once('close',()=>finish(false));
    try{notice.show();}catch{remove();finish(false);}
   });
  }
 };
}
// Explicitly hiding the window keeps the current session alive. Closing it
// still uses the normal encrypted-save close handler, never a forced exit.
function backgroundNotificationWindow(win){
 const available=()=>!win.isDestroyed()&&!win.webContents.isDestroyed();
 return {
  hide(){
   if(!available())return;
   win.webContents.setBackgroundThrottling(false);
   win.hide();
  },
  restore(){
   if(!available())return;
   if(win.isMinimized())win.restore();
   win.show();
   win.focus();
   win.webContents.setBackgroundThrottling(true);
  },
  quit(){if(available())win.close();},
 };
}
module.exports={desktopNotificationWindow,backgroundNotificationWindow};
