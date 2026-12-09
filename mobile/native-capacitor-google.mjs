import {createDesktopAuth} from '../windows/offline-cloud-auth.mjs';
import {resolveDesktopGoogleBackend} from '../windows/offline-google-backend-config.mjs';
import {callbackPath,validateMobileCallbackOrigin} from './mobile-oauth-handoff.mjs';
import {createNativeGoogleFlow} from './native-google-flow.mjs';

const exactEmail=/^[a-z0-9._+%-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/;

function ensureEmails(emails){
 if(!Array.isArray(emails)||emails.length<1||emails.length>4||
    new Set(emails).size!==emails.length||emails.some(email=>typeof email!=='string'||email.length>254||!exactEmail.test(email)))
  throw Error('Manjka veljaven seznam testnih računov.');
 return emails;
}
export function parseStagingEmails(value){
 if(typeof value!=='string'||value.length>1024)throw Error('Manjka seznam testnih računov.');
 return ensureEmails(value.split(',').map(email=>email.trim().toLowerCase()));
}
export function createCapacitorStagingGoogle({capacitor,stage,googleBuild,createClient}){
 // Only the generated staging bundle will be allowed to supply stage.
 if(stage?.nativeGoogleStaging!==true||capacitor?.isNativePlatform?.()!==true||
    !['ios','android'].includes(capacitor.getPlatform?.())||
    !['App','Browser'].every(name=>capacitor.isPluginAvailable?.(name)===true))return null;
 const callback=validateMobileCallbackOrigin(stage.callbackOrigin);
 if(!new URL(callback).hostname.startsWith('auth-test.'))throw Error('Neveljaven testni mobilni naslov.');
 const emails=new Set(ensureEmails(stage.emails));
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
  resume:(refreshToken,userId)=>auth.resume(refreshToken,userId),
  logout:()=>auth.logout(),
 });
}
