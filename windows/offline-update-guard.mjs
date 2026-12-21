// The installed updater calls this from its trusted main process. No window
// may discard a draft or continue accepting edits while a package takes over.
export function createUpdateGuard({canFreeze,cover,flush,version=()=>0}){
 let hold=null;
 const safe=state=>canFreeze()&&state.version===version()&&(!state.release.intact||state.release.intact());
 return {
  get active(){return hold!==null;},
  async prepare(){
   if(hold||!canFreeze())return false;
   const state={version:version(),release:cover(),ready:false};
   hold=state;
   try{
    await flush();
    if(hold!==state)return false;
    if(!safe(state)){hold=null;state.release();return false;}
    state.ready=true;
    return true;
   }catch(error){
    if(hold===state){hold=null;state.release();}
    throw error;
   }
  },
  release(){
   if(!hold)return false;
   const state=hold;hold=null;state.release();
   return true;
  },
  ready(){return hold?.ready===true&&safe(hold);},
 };
}

export function desktopUpdateOverlay(doc=document){
 const previous=doc.activeElement;
 const modal=doc.createElement('dialog');
 modal.dataset.updateOverlay='true';
 const setText=value=>{modal.textContent=value;};
 setText('Shranjujem lokalne spremembe pred posodobitvijo …');
 modal.setAttribute('aria-label','Priprava na posodobitev');
 modal.addEventListener('cancel',e=>e.preventDefault());
 doc.body.append(modal);
 try{modal.showModal();}catch(error){modal.remove();throw error;}
 const release=()=>{modal.remove();if(previous?.isConnected)previous.focus();};
 release.intact=()=>modal.isConnected&&modal.open;
 return release;
}
