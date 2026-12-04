// Development only: no cloud authorization or network uploads.
export function openBusinessPhotos(session){
 const attachments=session.configureAttachments({send:async()=>{throw Error('Cloud disabled');},canUpload:()=>false,isOnline:()=>false});
 let tail=Promise.resolve();const failures=new Map();
 return {
  save(projectId,file,id=crypto.randomUUID()){
   if(!projectId||!file||!file.type?.startsWith('image/'))throw Error('Neveljavna fotografija.');
   const metadata={id,projectId,name:file.name||'fotografija',type:file.type};
   const task=tail.then(async()=>{try{await attachments.enqueue(metadata,file);failures.delete(id);return metadata;}catch(error){failures.set(id,error);throw error;}});
   tail=task.catch(()=>{});return task;
  },
  remove:id=>{const task=tail.then(async()=>{try{await attachments.remove(id);failures.delete(id);}catch(error){failures.set(id,error);throw error;}});tail=task.catch(()=>{});return task;},
  load:id=>attachments.load(id),
  async flush(){await tail;if(failures.size)throw new AggregateError([...failures.values()],'Fotografije niso shranjene.');}
 };
}
