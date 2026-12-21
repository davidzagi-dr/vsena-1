// Use a dedicated encrypted session, separate from the business snapshot.
export async function openAttachmentCatalog(session){
 const restored=await session.restore();
 let entries=restored?.data??[],revision=restored?.revision??0,tail=Promise.resolve();
 if(!Array.isArray(entries))throw Error('Neveljaven seznam priponk.');
 function change(fn){
  const task=tail.then(async()=>{const next=fn(structuredClone(entries));if(!next)return;await session.persist(next,{},revision+1);entries=next;revision++;});
  tail=task.catch(()=>{});return task;
 }
 return {
  list(projectId){return structuredClone(entries.filter(e=>e.projectId===projectId&&!e.deleted));},
  get(id){return structuredClone(entries.find(e=>e.id===id&&!e.deleted)??null);},
  deletionProjects(){return [...new Set(entries.filter(e=>e.deleted===true&&!e.confirmed).map(e=>e.projectId))];},
  pendingDeletes(){return entries.filter(e=>e.deleted===true&&!e.confirmed).length;},
  deleted(projectId){return structuredClone(entries.filter(e=>e.projectId===projectId&&e.deleted===true));},
  applyDeletion(projectId,id){if(!projectId||!id)throw Error('Neveljaven izbris.');return change(next=>{const entry=next.find(e=>e.id===id);if(entry){if(entry.projectId!==projectId)throw Error('ID priponke že obstaja.');if(entry.deleted&&entry.confirmed)return null;entry.deleted=true;entry.confirmed=true;}else next.push({id,projectId,deleted:true,confirmed:true});return next;});},
  isDeleted(id){return entries.some(e=>e.id===id&&e.deleted===true);},
  markDeleted(id){return change(next=>{const entry=next.find(e=>e.id===id);if(!entry)throw Error('Priponka ne obstaja.');entry.deleted=true;return next;});},
  add(metadata){const m=structuredClone(metadata);if(!m.id||!m.projectId)throw Error('Manjka ID priponke ali projekta.');return change(next=>{const old=next.find(e=>e.id===m.id);if(old){if(old.deleted)return next;if(JSON.stringify(old)!==JSON.stringify(m))throw Error('ID priponke že obstaja.');return next;}return [...next,m];});},
  moveDraft(id,from,to){return change(next=>{
   const entry=next.find(e=>e.id===id&&!e.deleted);
   if(!entry||![from,to].includes(entry.projectId))throw Error('Priponka ni v osnutku projekta.');
   entry.projectId=to;
   return next;
  });},
  async flush(){await tail;},
  async close(){await tail;await session.close();}
 };
}
