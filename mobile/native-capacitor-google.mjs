import {createDesktopAuth} from '../windows/offline-cloud-auth.mjs';
import {resolveDesktopGoogleBackend} from '../windows/offline-google-backend-config.mjs';
import {callbackPath,validateMobileCallbackOrigin} from './mobile-oauth-handoff.mjs';
import {createNativeGoogleFlow} from './native-google-flow.mjs';

const exactEmail=/^[a-z0-9._+%-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/;

export function createCapacitorStagingGoogle({capacitor,stage,googleBuild,createClient}){
 // Only the generated staging bundle will be allowed to supply stage.
 if(stage?.nativeGoogleStaging!==true||capacitor?.isNativePlatform?.()!==true||
    !['ios','android'].includes(capacitor.getPlatform?.())||
    !['App','Browser'].every(name=>capacitor.isPluginAvailable?.(name)===true))return null;
 const callback=validateMobileCallbackOrigin(stage.callbackOrigin);
 if(!new URL(callback).hostname.startsWith('auth-test.'))throw Error('Neveljaven testni mobilni naslov.');
 if(!Array.isArray(stage.emails)||stage.emails.length<1||stage.emails.length>4||
    stage.emails.some(email=>typeof email!=='string'||!exactEmail.test(email)))throw Error('Manjka seznam testnih računov.');
 const emails=new Set(stage.emails);
 const {config,policy}=googleBuild;
 const backend=resolveDesktopGoogleBackend(config,policy);
 if(!backend.origin.startsWith('https://')||backend.origin===callback)throw Error('Manjka ločen HTTPS Supabase.');
 const exactRedirect=callback+callbackPath+'?kz_state=';
 const auth=createDesktopAuth(createClient,config,policy,{
  validateRedirect:url=>url.startsWith(exactRedirect)&&/^[a-f0-9]{64}$/.test(url.slice(exactRedirect.length)),
  allowEmail:email=>typeof email==='string'&&emails.has(email.trim().toLowerCase()),
 });
 const flow=createNativeGoogleFlow({authOrigin:backend.origin,callbackOrigin:callback,
  app:capacitor.Plugins.App,browser:capacitor.Plugins.Browser});
 return Object.freeze({
  signIn:()=>flow.signIn({begin:auth.beginGoogleLogin,exchangeAndApprove:auth.finishGoogleLogin}),
  cancel:()=>flow.cancel(),
  logout:()=>auth.logout(),
 });
}
