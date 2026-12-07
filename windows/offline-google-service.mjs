const origin='https://hxvwahlwcyztwzomfupy.supabase.co';
const key='sb_publishable_1ce2zfNQrTHfb4ag7dTLlw_nTcCLxJr';
const allowed={ 'gmail-api':new Set(['status','unreadCount','list','read','attachment','signature']), 'drive-backup':new Set(['status']) };
export function createGoogleService({client,userId,fetcher=fetch}){
 async function session(){
  const {data,error}=await client.auth.getSession();
  if(error||data?.session?.user?.id!==userId||!data.session.access_token)throw Error('Prijava se je spremenila.');
  const approval=await client.from('app_users').select('user_id').eq('user_id',userId).maybeSingle();
  if(approval.error||approval.data?.user_id!==userId)throw Error('Uporabnik ni odobren.');
  return data.session;
 }
 return async(service,body)=>{
  if(!Object.hasOwn(allowed,service)||!allowed[service].has(body?.action))throw Error('Dejanje ni dovoljeno v testni različici.');
  const s=await session();
  const response=await fetcher(origin+'/functions/v1/'+service,{method:'POST',headers:{Authorization:'Bearer '+s.access_token,apikey:key,'Content-Type':'application/json'},body:JSON.stringify(body)});
  const result=await response.json();
  await session();
  if(!response.ok||result.ok===false)throw Error(result.error||'Povezava ni uspela.');
  return result;
 };
}
