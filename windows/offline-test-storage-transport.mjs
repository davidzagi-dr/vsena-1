const bucketName='windows-test-attachments';
const segment=value=>{if(typeof value!=='string'||!/^[a-zA-Z0-9_-]{1,128}$/.test(value))throw Error('Neveljaven ID priponke ali projekta.');return value;};
function originalFilename(value){
 if(typeof value!=='string')return null;
 const name=value.trim();
 return name.length&&name.length<=512&&name!=='.'&&name!=='..'&&!/[\\/\x00-\x1f\x7f]/.test(name)?name:null;
}
export function createTestStorageTransport({client,userId,workspaceId}){
 if(workspaceId!=='windows-test'||!userId)throw Error('Zahtevana je ločena testna baza.');
 async function authorize(){
  const {data,error}=await client.auth.getUser();
  if(error||data?.user?.id!==userId)throw Error('AUTH_REQUIRED');
  const approval=await client.from('app_users').select('user_id').eq('user_id',userId).maybeSingle();
  if(approval.error||approval.data?.user_id!==userId)throw Error('AUTH_REQUIRED');
 }
 return {
 async listDeletions(projectId){
  await authorize();const project=segment(projectId),entries=[];
  for(let offset=0;;offset+=100){
   const {data,error}=await client.from('windows_test_attachment_deletions').select('attachment_id').eq('project_id',project).order('attachment_id').range(offset,offset+99);
   if(error)throw Error(error.message);
   for(const row of data||[])entries.push(segment(row.attachment_id));
   if(!data||data.length<100)break;
  }
  return entries;
 },
 async markDeleted(projectId,id){
  await authorize();const project=segment(projectId),attachment=segment(id);
  const {error}=await client.from('windows_test_attachment_deletions').insert({project_id:project,attachment_id:attachment});
  if(error&&error.code!=='23505')throw Error(error.message);
 },
 async list(projectId){
  const prefix=segment(projectId);await authorize();
  const bucket=client.storage.from(bucketName),entries=[];
  for(let offset=0;;offset+=100){
   const {data,error}=await bucket.list(prefix,{limit:100,offset,sortBy:{column:'name',order:'asc'}});
   if(error)throw Error(error.message);
   for(const item of data||[]){if(!item.id)continue;entries.push({id:segment(item.name),projectId,name:item.name,type:item.metadata?.mimetype||'application/octet-stream'});}
   if(!data||data.length<100)break;
  }
  return entries;
 },
 async download(projectId,id){
  const path=segment(projectId)+'/'+segment(id);
  await authorize();
  const bucket=client.storage.from(bucketName);
  const [file,info]=await Promise.all([bucket.download(path),bucket.info(path)]);
  if(file.error||!(file.data instanceof Blob))throw Error(file.error?.message||'Prenos ni uspel.');
  // A transient metadata failure must not permanently cache the storage ID as the display name.
  if(info.error)throw Error(info.error.message||'Podatki priponke niso dosegljivi.');
  return {blob:file.data,name:originalFilename(info.data?.metadata?.originalFilename)||id};
 },
 async send({projectId,id,name,blob}){
  const path=segment(projectId)+'/'+segment(id);
  if(!(blob instanceof Blob))throw Error('Neveljavna datoteka.');
  await authorize();
  const bucket=client.storage.from(bucketName);
  const filename=originalFilename(name);
  const uploaded=await bucket.upload(path,blob,{upsert:false,contentType:blob.type||'application/octet-stream',
   ...(filename?{metadata:{originalFilename:filename}}:{})});
  // Even on an ambiguous upload error, acknowledge only after matching readback.
  const result=await bucket.download(path);
  if(result.error||!(result.data instanceof Blob))throw Error(uploaded.error?.message||'Prenos ni potrjen.');
  const a=new Uint8Array(await blob.arrayBuffer()),b=new Uint8Array(await result.data.arrayBuffer());
  if(a.length!==b.length||a.some((value,i)=>value!==b[i]))throw Error('Vsebina priponke se ne ujema.');
 }
 };
}
