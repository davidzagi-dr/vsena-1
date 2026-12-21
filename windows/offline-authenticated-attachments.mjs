import {createAccessGuard} from './offline-access-guard.mjs';
import {openTestAttachmentQueue} from './offline-test-attachment-queue.mjs';
import {createTestStorageTransport} from './offline-test-storage-transport.mjs';
export function openAuthenticatedAttachments({client,userId,workspaceId,session,online,events,timers,catalog:localCatalog,onPending}){
 const transport=createTestStorageTransport({client,userId,workspaceId});
 const queue=openTestAttachmentQueue({session,workspaceId,catalog:localCatalog,onPending,send:async attachment=>{
  if((await transport.listDeletions(attachment.projectId)).includes(attachment.id))return;
  if(!localCatalog?.isDeleted(attachment.id))await transport.send(attachment);
 },online,events,timers,canUpload:async projectId=>{
  if(projectId.startsWith('draft-'))return false;
  await createAccessGuard(client,userId)();
  const {data,error}=await client.from('business_data').select('data').eq('id','windows-test').single();
  if(error)throw Error(error.message);
  return Array.isArray(data?.data?.projects)&&data.data.projects.some(p=>p.id===projectId);
 }});
 return {
 async save(projectId,file,id=crypto.randomUUID()){
  if(!projectId||!(file instanceof Blob))throw Error('Neveljavna priponka.');
  const metadata={id,projectId,name:file.name||'priponka',type:file.type,created:Date.now()};
  await queue.save(metadata,file);return metadata;
 },
 async pull(projectId,catalog){
  for(const entry of catalog.deleted(projectId)){
   if(entry.confirmed)continue;
   if(!projectId.startsWith('draft-'))await transport.markDeleted(projectId,entry.id);
   await catalog.applyDeletion(projectId,entry.id);
  }
  if(projectId.startsWith('draft-'))return catalog.list(projectId);
  for(const id of await transport.listDeletions(projectId))await catalog.applyDeletion(projectId,id);
  const entries=await transport.list(projectId);
  for(const entry of entries){
   if(catalog.isDeleted(entry.id))continue;
   const existing=await queue.load(entry.id);
   if(existing&&existing.metadata.projectId!==projectId)throw Error('ID priponke že obstaja.');
   let metadata=existing?.metadata;
   if(!metadata){
    const {blob,name}=await transport.download(projectId,entry.id);
    metadata=await queue.cache({...entry,name,created:Date.now()},blob);
   }
   if(!catalog.get(entry.id))await catalog.add(metadata);
  }
  return catalog.list(projectId);
 },
 async markDeleted(projectId,id,catalog){
  if(!catalog.isDeleted(id))await catalog.markDeleted(id);
  if(!online())return;
  if(!projectId.startsWith('draft-'))await transport.markDeleted(projectId,id);
  await catalog.applyDeletion(projectId,id);
 },
 report:queue.report,load:queue.load,drain:queue.drain,close:queue.close
 };
}
