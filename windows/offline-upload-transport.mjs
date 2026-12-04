// Reuse existing sender, which verifies matching remote bytes on duplicate path.
export function attachmentTransport(send,canUpload){
 return async(id,item)=>{
  const m=item?.metadata;
  if(!m||m.id!==id||typeof m.projectId!=="string"||!m.projectId||typeof m.name!=="string"||!Number.isSafeInteger(m.created)||!(item.blob instanceof Blob))throw Error("Neveljavna priponka.");
  if(!await canUpload(m.projectId))throw Error("Projekt še ni sinhroniziran.");
  await send({...m,blob:item.blob});
  return {id,confirmed:true};
 };
}
