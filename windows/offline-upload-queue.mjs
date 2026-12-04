// Transport must implement idempotent upload by stable attachment ID.
// Pending IDs must come from the durable encrypted snapshot.
export async function drainUploads({ids,store,upload,acknowledge,isOnline=()=>true}){
 const result={uploaded:[],failed:[],remaining:[]};
 for(const id of new Set(ids)){
  if(!isOnline()){result.remaining.push(id);continue;}
  try{
   const item=await store.load(id);
   if(!item)throw Error("Manjka lokalna priponka.");
   const receipt=await upload(id,item);
   if(receipt?.id!==id||receipt.confirmed!==true)throw Error("Prenos ni potrjen.");
   await acknowledge(id,receipt);
   result.uploaded.push(id);
  }catch(error){result.failed.push({id,message:String(error?.message||error)});result.remaining.push(id);}
 }
 return result;
}
