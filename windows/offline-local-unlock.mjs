import {createOfflineSession} from './offline-session.mjs';
// Local access only: never grants a server session or approval.
export async function unlockLocalBusiness(userId,password,openSession=createOfflineSession){
 if(typeof userId!=='string'||!userId.trim()||typeof password!=='string'||!password)throw Error('Vnesi uporabnika in lokalno geslo.');
 const session=await openSession('business-cloud-test:'+userId,password);
 try{
  const restored=await session.restore();
  const state=restored?.data;
  if(!state?.local||!state?.remote||!Number.isSafeInteger(state.remote.revision))throw Error('Najprej je potrebna spletna prijava in sinhronizacija.');
  return {session,userId,localOnly:true};
 }catch(error){await session.close();throw error;}
}
