import test from "node:test";
import assert from "node:assert/strict";
import {drainUploads} from "./offline-upload-queue.mjs";
test("only confirmed uploads are acknowledged; failures remain pending",async()=>{
 const ack=[];
 const result=await drainUploads({ids:["a","b","a","c"],store:{load:async id=>id==="c"?null:{}},upload:async id=>({id,confirmed:id==="a"}),acknowledge:async id=>ack.push(id)});
 assert.deepEqual(ack,["a"]);
 assert.deepEqual(result.remaining,["b","c"]);
});
test("offline and failed acknowledgement preserve pending IDs",async()=>{
 const args={ids:["a"],store:{load:async()=>({})},upload:async id=>({id,confirmed:true}),acknowledge:async()=>{throw Error("disk full");}};
 assert.deepEqual((await drainUploads(args)).remaining,["a"]);
 assert.deepEqual((await drainUploads({...args,isOnline:()=>false,upload:async()=>assert.fail("offline")})).remaining,["a"]);
});
