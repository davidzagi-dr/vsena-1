import {issueTestInvoice} from './offline-test-invoice-number.mjs';
// Authenticated transport; existing workspace is opt-in and read-only.
export function createSupabaseTransport({client,userId,workspaceId,allowWrite=false,allowExistingRead=false}){
 if(!userId||!workspaceId||(workspaceId==='zagorc'&&(!allowExistingRead||allowWrite)))throw Error('Isolated test workspace required');
 async function authorize(){
  const {data,error}=await client.auth.getUser();
  if(error||data?.user?.id!==userId)throw Error('AUTH_REQUIRED');
  const approval=await client.from('app_users').select('user_id').eq('user_id',userId).maybeSingle();
  if(approval.error||approval.data?.user_id!==userId)throw Error('AUTH_REQUIRED');
 }
 const transport={
  async issueTestInvoice(id,year){
   if(workspaceId!=='windows-test'||!allowWrite)throw Error('Zahtevano je testno okolje.');
   for(let attempt=0;attempt<5;attempt++){
    const remote=await transport.read();
    const next=issueTestInvoice(workspaceId,remote.data,id,year);
    if(remote.data.invoices.find(x=>x.id===id)?.number)return remote;
    try{const revision=await transport.write(next,remote.revision);return {data:next,revision};}
    catch(error){if(!String(error.message).includes('SYNC_CONFLICT')||attempt===4)throw error;}
   }
  },
  async read(){
   await authorize();
   const {data,error}=await client.from('business_data').select('data,revision').eq('id',workspaceId).single();
   if(error)throw Error(error.message);
   await authorize();
   if(!data?.data||typeof data.data!=='object'||Array.isArray(data.data)||!Object.keys(data.data).length||!Number.isSafeInteger(data.revision)||data.revision<0)throw Error('Invalid remote state');
   return data;
  },
  async write(data,revision){
   if(!allowWrite)throw Error('Test writes disabled');
   if(!Number.isSafeInteger(revision)||revision<0||!data||Object.hasOwn(data,'previewPhotos')||Object.hasOwn(data,'previewPhotoDeletes'))throw Error('Invalid upload');
   await authorize();
   const result=await client.rpc('save_business_data',{p_id:workspaceId,p_data:data,p_revision:revision});
   if(result.error)throw Error(result.error.message);
   if(result.data!==revision+1)throw Error('Unconfirmed revision');
   return result.data;
  }
 };
 return transport;
}
