import {resolveGoogleBuildRecord} from './offline-google-build-config.mjs';
import {createAccessGuard} from './offline-access-guard.mjs';

const allowed=new Set(['status','list','read','unreadCount','attachment','signature']);
export function mobileMailbox(build,identity,fetcher=fetch){
 if(build?.kind!=='isolated')throw Error('Zahtevano je ločeno okolje.');
 const {backend}=resolveGoogleBuildRecord(build);
 const authorize=createAccessGuard(identity.client,identity.userId);
 return {
  readOnly:true,
  async request(service,body,token){
   if(service!=='gmail-api'||!allowed.has(body?.action))throw Error('Mobilni preizkus omogoča samo branje pošte.');
   if(!token)throw Error('Potrebna je prijava.');
   await authorize();
   let result;
   try{
    const response=await fetcher(backend.origin+'/functions/v1/gmail-api',{
     method:'POST',redirect:'error',cache:'no-store',credentials:'omit',
     signal:AbortSignal.timeout(30000),
     headers:{apikey:backend.publishableKey,Authorization:'Bearer '+token,'Content-Type':'application/json'},
     body:JSON.stringify(body)
    });
    if(!response.ok)throw Error();
    result=await response.json();
    if(result?.ok!==true)throw Error();
   }catch{throw Error('Pošte ni mogoče naložiti. Preveri povezavo in dostop do Gmaila.');}
   await authorize();
   return result;
  }
 };
}
