// Reuse the encrypted attachment ID. Draft IDs are never eligible for upload.
export async function moveDraftAttachments(catalog,load,save,from,to){
 if(!from?.startsWith('draft-')||!to||to.startsWith('draft-'))throw Error('Neveljaven prenos priponk osnutka.');
 for(const item of catalog.list(from)){
  const record=await load(item.id);
  if(!record?.blob||![from,to].includes(record.metadata?.projectId))throw Error('Priponke osnutka ni mogoče prebrati.');
  if(record.metadata.projectId!==to)await save({...item,projectId:to},record.blob);
  await catalog.moveDraft(item.id,from,to);
 }
}
