import assert from "node:assert/strict";
import test from "node:test";
import {offlineStore} from "./offline-store.mjs";

const pass="test-password-1234";
const snap=n=>({revision:n,data:{projects:[{id:String(n)}]},baseline:{projects:[]}});

test("failed encrypted write cannot be acknowledged by flush or load",async()=>{
 const map=new Map();
 let fail=true;
 const storage={
  getItem:key=>map.get(key)??null,
  setItem:(key,value)=>{if(fail)throw Error("disk full");map.set(key,value);}
 };
 const store=offlineStore(storage,"test-user",pass);
 await assert.rejects(store.save(snap(1)),/disk full/);
 await assert.rejects(store.flush(),/disk full/);
 await assert.rejects(store.load(),/disk full/);
 assert.equal(map.size,0);
 fail=false;
 await store.save(snap(2));
 await store.flush();
 assert.deepEqual(await store.load(),snap(2));
});

test("queued writes remain in order after the first write fails",async()=>{
 const map=new Map();let calls=0;
 const storage={
  getItem:key=>map.get(key)??null,
  setItem:(key,value)=>{if(++calls===1)throw Error("one-time failure");map.set(key,value);}
 };
 const store=offlineStore(storage,"second-user",pass);
 const first=store.save(snap(1));
 const second=store.save(snap(2));
 const results=await Promise.allSettled([first,second]);
 assert.equal(results[0].status,"rejected");
 assert.equal(results[1].status,"fulfilled");
 await store.flush();
 assert.deepEqual(await store.load(),snap(2));
});

test("detached flush preserves failure signaling",async()=>{
 const storage={getItem:()=>null,setItem:()=>{throw Error("storage blocked");}};
 const {flush,save}=offlineStore(storage,"third-user",pass);
 await assert.rejects(save(snap(1)),/storage blocked/);
 await assert.rejects(flush(),/storage blocked/);
});
