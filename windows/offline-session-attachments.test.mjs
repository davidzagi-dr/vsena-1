import test from "node:test";
import assert from "node:assert/strict";
import {createOfflineSession} from "./offline-session.mjs";
test("session waits for attachment writes and reopens pending queue",async()=>{
 const map=new Map();
 const open=async()=>({getItem:k=>map.get(k),setItem:(k,v)=>map.set(k,v),close:()=>{}});
 const acquire=async()=>async()=>{};
 const make=()=>createOfflineSession("owner","test-password-1234",open,acquire);
 let online=false,sent=0;
 const options={isOnline:()=>online,canUpload:()=>true,send:async f=>{assert.equal(await f.blob.text(),"photo");sent++;}};
 const first=await make(),files=first.configureAttachments(options);
 const write=files.enqueue({id:"a",projectId:"p",name:"a.jpg",created:123},new Blob(["photo"]));
 await Promise.all([write,first.close()]);
 assert.throws(()=>files.drain(),/zaprta/);
 const second=await make(),restored=second.configureAttachments(options);
 assert.deepEqual((await restored.drain()).remaining,["a"]);
 online=true;
 assert.deepEqual((await restored.drain()).uploaded,["a"]);
 assert.equal(sent,1);
 await second.close();
});

test("failed attachment write remains visible at close",async()=>{
 const map=new Map();let closed=false;
 const open=async()=>({getItem:k=>map.get(k),setItem:(k,v)=>{if(k.startsWith("attachment:"))throw Error("disk full");map.set(k,v);},close:()=>{closed=true;}});
 const session=await createOfflineSession("owner","test-password-1234",open,async()=>async()=>{});
 const files=session.configureAttachments({send:async()=>{},canUpload:()=>true});
 await assert.rejects(files.enqueue({id:"a",projectId:"p",name:"a.jpg",created:123},new Blob(["photo"])),/disk full/);
 await assert.rejects(session.close(),/priponke niso shranjene/);
 assert.equal(closed,true);
});
