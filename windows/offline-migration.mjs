// Caller must hold the exclusive owner lock and verify online ownership.
// Never delete legacy records here; cleanup requires a separate migration gate.
export async function migrateSnapshot(session,snapshot){
 if(!snapshot||!Number.isSafeInteger(snapshot.revision)||snapshot.revision<0||!snapshot.data||!snapshot.baseline)throw Error("Neveljavni podatki za migracijo.");
 const expected=JSON.parse(JSON.stringify(snapshot));
 const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 const existing=await session.restore();
 if(existing){
  if(!equal(existing,expected))throw Error("Lokalna kopija že obstaja; samodejni prepis ni dovoljen.");
  return {status:"already-verified"};
 }
 await session.persist(expected.data,expected.baseline,expected.revision);
 const restored=await session.restore();
 if(!equal(restored,expected))throw Error("Preverjanje lokalne kopije ni uspelo.");
 return {status:"verified"};
}
