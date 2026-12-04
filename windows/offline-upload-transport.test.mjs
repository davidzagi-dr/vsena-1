import test from "node:test";
import assert from "node:assert/strict";
import {attachmentTransport} from "./offline-upload-transport.mjs";
const item={metadata:{id:"a",projectId:"p",name:"photo.jpg",created:123,type:"image/jpeg"},blob:new Blob(["test"])};
test("transport preserves stable attachment identity",async()=>{
 let sent;
 const upload=attachmentTransport(async f=>{sent=f;},async p=>p==="p");
 assert.deepEqual(await upload("a",item),{id:"a",confirmed:true});
 assert.equal(sent.blob,item.blob);
 assert.equal(sent.created,123);
 await assert.rejects(upload("b",item),/Neveljavna/);
});
test("unsynced project or failed upload never yields receipt",async()=>{
 await assert.rejects(attachmentTransport(()=>assert.fail("sent"),()=>false)("a",item),/sinhroniziran/);
 await assert.rejects(attachmentTransport(async()=>{throw Error("network");},()=>true)("a",item),/network/);
});
