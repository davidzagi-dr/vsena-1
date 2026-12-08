import {createMobileOAuthHandoff} from './mobile-oauth-handoff.mjs';

// For the staging Capacitor shell. It owns this invocation and never receives
// codes via WebView navigation or browser query parameters. The auth adapter
// must do the SDK exchange and verify the user's current server-side approval.
export function createNativeGoogleFlow({app, browser, callbackOrigin, authOrigin}){
 if(typeof app?.addListener!=='function'||typeof browser?.open!=='function')
  throw Error('Mobilni povratek ni na voljo.');
 let active=null;
 const handoff=createMobileOAuthHandoff({callbackOrigin,authOrigin,
  openExternal:url=>{
   active.opened=true;
   return browser.open({url,presentationStyle:'fullscreen'});
  }});
 async function signIn(auth){
  if(active)throw Error('Prijava že poteka.');
  if(typeof auth?.begin!=='function'||typeof auth?.exchangeAndApprove!=='function')
   throw Error('Manjka preverjanje mobilne prijave.');
  const operation={cancelled:false,finishing:false,opened:false};
  active=operation;
  let listener;
  try{
   listener=await app.addListener('appUrlOpen',event=>{
    if(active===operation&&!operation.cancelled)handoff.receive(event?.url);
   });
   if(operation.cancelled)throw Error('Mobilna Google prijava je bila prekinjena.');
   const code=await handoff.begin(redirect=>auth.begin(redirect));
   if(operation.cancelled)throw Error('Mobilna Google prijava je bila prekinjena.');
   operation.finishing=true;
   // Cancellation no longer interrupts a server code exchange already in flight.
   return await auth.exchangeAndApprove(code);
  }finally{
   handoff.cancel();
   try{await listener?.remove();}catch{}
   if(operation.opened)try{await browser.close?.();}catch{}
   if(active===operation)active=null;
  }
 }
 return {
  signIn,
  cancel(){
   if(!active||active.finishing)return false;
   active.cancelled=true;
   handoff.cancel();
   return true;
  },
 };
}
