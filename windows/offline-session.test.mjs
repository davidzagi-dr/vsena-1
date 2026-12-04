import test from "node:test";
import assert from "node:assert/strict";
import {createOfflineSession} from "./offline-session.mjs";
const pass="test-password-1234";
test("close waits for durable write and is idempotent",async()=>{
 const map=new Map();let closes=0;
 const adapter=async()=>({getItem:k=>map.get(k)??null,setItem:async(k,v)=>{await new Promise(r=>setTimeout(r,20));map.set(k,v);},close:()=>closes++});
 const session=await createOfflineSession("a",pass,adapter,async()=>async()=>{});
 const data={projects:[{id:"test"}]},baseline={projects:[]};
 const saved=session.persist(data,baseline,3);
 await Promise.all([saved,session.close(),session.close()]);
 assert.equal(closes,1);
 assert.throws(()=>session.persist(data,baseline,4));
 const reopened=await createOfflineSession("a",pass,adapter,async()=>async()=>{});
 assert.deepEqual(await reopened.restore(),{data,baseline,revision:3});
 await reopened.close();
});
test("close reports failed write",async()=>{
 let closed=false;
 const session=await createOfflineSession("a",pass,async()=>({getItem:()=>null,setItem:()=>{throw Error("disk full");},close:()=>{closed=true;}}),async()=>async()=>{});
 await assert.rejects(session.persist({projects:[]},{projects:[]},1),/disk full/);
 await assert.rejects(session.close(),/disk full/);
 assert.equal(closed,true);
});
