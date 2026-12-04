// Fail closed where Web Locks are unavailable. Lock is scoped to origin and owner.
export async function acquireOfflineLock(owner,locks=globalThis.navigator?.locks){
 if(typeof owner!=="string"||!owner||!locks?.request)throw Error("Varno zaklepanje lokalne shrambe ni na voljo.");
 let release,ready,fail;
 const held=new Promise(resolve=>{release=resolve;});
 const acquired=new Promise((resolve,reject)=>{ready=resolve;fail=reject;});
 const completion=locks.request("kamenzagi-offline:"+encodeURIComponent(owner),{mode:"exclusive",ifAvailable:true},async lock=>{
  if(!lock){fail(Error("Lokalna shramba je že odprta v drugem oknu."));return;}
  ready();await held;
 });
 completion.catch(fail);
 await acquired;
 return async()=>{release();await completion;};
}
