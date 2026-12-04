import test from "node:test";
import assert from "node:assert/strict";
import {attachmentStore} from "./offline-attachment-store.mjs";
test("attachment persists across adapter instances and isolates owners",async()=>{
 const map=new Map(),storage={getItem:k=>map.get(k),setItem:(k,v)=>map.set(k,v)};
 const pass="test-password-1234",metadata={name:"photo.jpg",pending:true};
 await attachmentStore(storage,"a",pass).save("1",metadata,new Blob(["test"]));
 const restored=await attachmentStore(storage,"a",pass).load("1");
 assert.deepEqual(restored.metadata,metadata);
 assert.equal(await restored.blob.text(),"test");
 assert.equal(await attachmentStore(storage,"b",pass).load("1"),null);
 assert.ok(!JSON.stringify([...map.values()]).includes("photo.jpg"));
});
test("failed attachment write is rejected",async()=>{
 const store=attachmentStore({setItem:()=>{throw Error("disk full");}},"a","test-password-1234");
 await assert.rejects(store.save("1",{},new Blob(["test"])),/disk full/);
});
