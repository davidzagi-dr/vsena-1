import {sealAttachment,openAttachment} from "./offline-attachment.mjs";
// Requires exclusive owner session lock. Adapter must commit atomically.
export function attachmentStore(storage,owner,password){
 const prefix="attachment:"+encodeURIComponent(owner)+":";
 const key=id=>{if(typeof id!=="string"||!id)throw Error("Neveljaven ID.");return prefix+encodeURIComponent(id);};
 return {
 async save(id,metadata,blob){
  const record=await sealAttachment(owner,id,password,metadata,blob);
  await storage.setItem(key(id),record);
 },
 async remove(id){await storage.removeItem(key(id));},
 async load(id){
  const record=await storage.getItem(key(id));
  return record==null?null:openAttachment(owner,id,password,record);
 }
 };
}
