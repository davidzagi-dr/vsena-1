import {openTestAttachmentQueue} from './offline-test-attachment-queue.mjs';
import {createTestStorageTransport} from './offline-test-storage-transport.mjs';
export function openAuthenticatedAttachments({client,userId,workspaceId,session,online,events,timers}){
 const transport=createTestStorageTransport({client,userId,workspaceId});
 const queue=openTestAttachmentQueue({session,workspaceId,send:transport.send,online,events,timers,canUpload:async projectId=>{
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
 load:queue.load,drain:queue.drain,close:queue.close
 };
}
