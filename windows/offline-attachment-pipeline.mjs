import {attachmentStore} from "./offline-attachment-store.mjs";
import {drainUploads} from "./offline-upload-queue.mjs";
import {attachmentTransport} from "./offline-upload-transport.mjs";
// Caller holds exclusive owner lock. Pending index must be durably encrypted.
// Stable IDs must be unique; retries must reuse the same metadata.
export function attachmentPipeline({storage,owner,password,pending,send,canUpload,isOnline}){
 const store=attachmentStore(storage,owner,password);
 const upload=attachmentTransport(send,canUpload);
 let queue=Promise.resolve();
 function serial(fn){const task=queue.then(fn);queue=task.catch(()=>{});return task;}
 return {
  enqueue(metadata,blob){return serial(async()=>{
   if(!metadata?.id)throw Error("Manjka ID priponke.");
   // Reserve ID before writing bytes so interrupted writes remain visible.
   await pending.add(metadata.id);
   await store.save(metadata.id,metadata,blob);
  });},
  remove:id=>serial(async()=>{await pending.remove(id);await store.remove(id);}),
  load:id=>store.load(id),
  drain(){return serial(async()=>drainUploads({ids:await pending.list(),store,upload,isOnline,acknowledge:id=>pending.remove(id)}));}
 };
}
