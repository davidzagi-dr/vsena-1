// Test-only adapter; does not grant cloud authorization.
export async function openBusinessAdapter(session, initialData){
 const restored=await session.restore();
 let revision=restored?.revision??0;
 let data=restored?.data??initialData;
 let tail=Promise.resolve();
 let lastError=null;
 return {
  get data(){return JSON.parse(JSON.stringify(data));},
  save(next){
   const captured=JSON.parse(JSON.stringify(next));
   const task=tail.then(async()=>{
    try{await session.persist(captured,null,revision+1);revision++;data=captured;lastError=null;}
    catch(error){lastError=error;throw error;}
   });
   tail=task.catch(()=>{});return task;
  },
  async flush(){await tail;if(lastError)throw lastError;}
 };
}
