const documents=Object.freeze({
 pdf:'application/pdf',txt:'text/plain',doc:'application/msword',xls:'application/vnd.ms-excel',
 docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
 xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
});
const images=Object.freeze({jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',gif:'image/gif',webp:'image/webp',
 heic:'image/heic',heif:'image/heif',avif:'image/avif',bmp:'image/bmp',tif:'image/tiff',tiff:'image/tiff'});
const limit=20*1024*1024;
function attachmentContent(file){
 if(!(file instanceof Blob)||file.size<1||file.size>limit)throw Error('Neveljavna priponka ali več kot 20 MB.');
 const name=typeof file.name==='string'?file.name.trim():'';
 const extension=name.match(/\.([a-z0-9]+)$/i)?.[1].toLowerCase();
 const byExtension=Object.hasOwn(documents,extension)?documents[extension]:Object.hasOwn(images,extension)?images[extension]:null;
 const allowedImage=Object.values(images).includes(file.type);
 const generic=!file.type||file.type==='application/octet-stream';
 const type=byExtension&&(generic||file.type===byExtension)?byExtension:!name&&allowedImage?file.type:null;
 if(!type)throw Error('Neveljavna vrsta priponke.');
 return {name:name||'fotografija',type,blob:file.type===type?file:file.slice(0,file.size,type)};
}
// Development only: no cloud authorization or network uploads.
export function openBusinessPhotos(session){
 const attachments=session.configureAttachments({send:async()=>{throw Error('Cloud disabled');},canUpload:()=>false,isOnline:()=>false});
 let tail=Promise.resolve();const failures=new Map();
 return {
  save(projectId,file,id=crypto.randomUUID()){
   if(!projectId)throw Error('Neveljavna priponka.');
   const {name,type,blob}=attachmentContent(file);
   const metadata={id,projectId,name,type};
   const task=tail.then(async()=>{try{await attachments.enqueue(metadata,blob);failures.delete(id);return metadata;}catch(error){failures.set(id,error);throw error;}});
   tail=task.catch(()=>{});return task;
  },
  remove:id=>{const task=tail.then(async()=>{try{await attachments.remove(id);failures.delete(id);}catch(error){failures.set(id,error);throw error;}});tail=task.catch(()=>{});return task;},
  load:id=>attachments.load(id),
  async flush(){await tail;if(failures.size)throw new AggregateError([...failures.values()],'Fotografije niso shranjene.');}
 };
}
