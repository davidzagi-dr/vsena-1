import test from "node:test";
import assert from "node:assert/strict";
import {acquireOfflineLock} from "./offline-lock.mjs";
test("same owner cannot open two writer sessions; different owners can",async()=>{
 const active=new Set();
 const locks={async request(name,options,callback){
  if(active.has(name))return callback(null);
  active.add(name);try{return await callback({name});}finally{active.delete(name);}
 }};
 const release=await acquireOfflineLock("a",locks);
 await assert.rejects(acquireOfflineLock("a",locks),/drugem oknu/);
 const other=await acquireOfflineLock("b",locks);
 await other();await release();
 const again=await acquireOfflineLock("a",locks);await again();
 assert.equal(active.size,0);
});
test("unsupported lock API fails closed",async()=>{
 await assert.rejects(acquireOfflineLock("a",{}),/ni na voljo/);
});
