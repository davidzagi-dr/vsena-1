import {createDesktopAuth} from './offline-cloud-auth.mjs';
import {openCloudReader} from './offline-cloud-reader.mjs';
import {bindCloudOverview} from './offline-cloud-view.mjs';

export function bindCloudLogin({createClient,openSession,form,email,password,status,root,refresh}){
 const auth=createDesktopAuth(createClient);
 let session=null,view=null,busy=false;
 refresh.disabled=true;
 async function login(event){
  event.preventDefault();
  if(busy||session)return;
  busy=true;status.textContent='Prijava…';
  try{
   const identity=await auth.login(email.value,password.value);
   password.value='';
   session=await openSession(identity.userId);
   const reader=await openCloudReader({...identity,session});
   view=bindCloudOverview({reader,root,status,refresh});
   form.hidden=true;refresh.disabled=false;
   await view.load();
  }catch(error){
   await view?.dispose();view=null;
   try{await session?.close();}catch{}
   session=null;try{await auth.logout();}catch{}
   root.replaceChildren();form.hidden=false;refresh.disabled=true;status.textContent='Prijava ali odklepanje ni uspelo.';
  }finally{password.value='';busy=false;}
 }
 form.addEventListener('submit',login);
 return {async logout(){if(busy)return;busy=true;try{await view?.dispose();view=null;await session?.close();session=null;}finally{try{await auth.logout();}finally{root.replaceChildren();form.hidden=false;refresh.disabled=true;status.textContent='Odjavljeni';busy=false;}}}};
}
