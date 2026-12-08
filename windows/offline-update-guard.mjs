// The installed updater calls this from its trusted main process. No window
// may discard a draft or continue accepting edits while a package takes over.
export function createUpdateGuard({canFreeze,cover,flush}){
 let hold=null;
 return {
  get active(){return hold!==null;},
  async prepare(){
   if(hold||!canFreeze())return false;
   const state={release:cover(),ready:false};
   hold=state;
   try{
    await flush();
    if(hold!==state)return false;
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
  ready(){return hold?.ready===true;},
 };
}

export function desktopUpdateOverlay(doc=document){
 const previous=doc.activeElement;
 const modal=doc.createElement('dialog');
 const setText=value=>{modal.textContent=value;};
 setText('Shranjujem lokalne spremembe pred posodobitvijo …');
 modal.setAttribute('aria-label','Priprava na posodobitev');
 modal.addEventListener('cancel',e=>e.preventDefault());
 doc.body.append(modal);
 try{modal.showModal();}catch(error){modal.remove();throw error;}
 return ()=>{modal.remove();if(previous?.isConnected)previous.focus();};
}
