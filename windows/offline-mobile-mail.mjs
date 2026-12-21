import {resolveGoogleBuildRecord} from './offline-google-build-config.mjs';
import {createAccessGuard} from './offline-access-guard.mjs';

const allowed=new Set(['status','list','read','unreadCount','attachment','signature']);
export function mobileMailbox(build,identity,fetcher=fetch){
 if(build?.kind!=='isolated')throw Error('Zahtevano je ločeno okolje.');
 const {backend}=resolveGoogleBuildRecord(build);
 const authorize=createAccessGuard(identity.client,identity.userId);
 return {
  readOnly:true,
  async drive(body,token){
   const {action,start,stamp}=body||{};
   if(!token||!['status','restore-trial'].includes(action))throw Error('Dejanje ni dovoljeno.');
   const payload=action==='status'?{action}:{action,start,stamp};
   if(action==='restore-trial'&&(!Number.isSafeInteger(start)||start<0||
     (start>0&&(typeof stamp!=='string'||!Number.isFinite(Date.parse(stamp))))))throw Error('Neveljaven korak obnovitve.');
   await authorize();
   const response=await fetcher(backend.origin+'/functions/v1/drive-backup',{
    method:'POST',redirect:'error',cache:'no-store',credentials:'omit',
    signal:AbortSignal.timeout(60000),
    headers:{apikey:backend.publishableKey,Authorization:'Bearer '+token,'Content-Type':'application/json'},
    body:JSON.stringify(payload)
   }).catch(()=>{throw Error('Drive trenutno ni dosegljiv.');});
   if(response.status===403)throw Error('Preverjanje je na voljo samo odobrenemu skrbniku kopij.');
   if(!response.ok)throw Error('Preveri povezavo in počakaj na zaključek kopiranja.');
   const report=await response.json().catch(()=>null);
   await authorize();
   if(!report||report.ok===false)throw Error('Stanja kopije ni mogoče potrditi.');
   return report;
  },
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
