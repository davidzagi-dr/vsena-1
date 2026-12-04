import test from "node:test";
import assert from "node:assert/strict";
import {migrateSnapshot} from "./offline-migration.mjs";
const snapshot={revision:3,data:{projects:[{id:"a"}]},baseline:{projects:[]}};
test("migration verifies roundtrip and is repeatable",async()=>{
 let value=null,writes=0;
 const session={restore:async()=>value,persist:async(data,baseline,revision)=>{writes++;value={data,baseline,revision};}};
 assert.equal((await migrateSnapshot(session,snapshot)).status,"verified");
 assert.equal((await migrateSnapshot(session,snapshot)).status,"already-verified");
 assert.equal(writes,1);
});
test("existing divergent snapshot is never overwritten",async()=>{
 const session={restore:async()=>({...snapshot,revision:4}),persist:async()=>assert.fail("overwrite")};
 await assert.rejects(migrateSnapshot(session,snapshot),/prepis/);
});
test("failed readback is not reported as success",async()=>{
 await assert.rejects(migrateSnapshot({restore:async()=>null,persist:async()=>{}},snapshot),/Preverjanje/);
});
test("failed write propagates",async()=>{
 await assert.rejects(migrateSnapshot({restore:async()=>null,persist:async()=>{throw Error("disk full");}},snapshot),/disk full/);
});
