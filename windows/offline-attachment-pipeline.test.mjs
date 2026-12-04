import test from "node:test";
import assert from "node:assert/strict";
import {attachmentPipeline} from "./offline-attachment-pipeline.mjs";
test("offline enqueue survives reopen and retries after failed upload",async()=>{
 const map=new Map(),ids=new Set();
 const storage={getItem:k=>map.get(k),setItem:(k,v)=>map.set(k,v)};
 const pending={add:async id=>ids.add(id),list:async()=>[...ids],remove:async id=>ids.delete(id)};
 let online=false,fail=true,sent=0;
 const options={storage,pending,owner:"a",password:"test-password-1234",isOnline:()=>online,canUpload:()=>true,send:async f=>{if(fail)throw Error("network");assert.equal(await f.blob.text(),"photo");sent++;}};
 await attachmentPipeline(options).enqueue({id:"a",projectId:"p",name:"photo.jpg",created:123},new Blob(["photo"]));
 const reopened=attachmentPipeline(options);
 assert.deepEqual((await reopened.drain()).remaining,["a"]);
 online=true;
 assert.deepEqual((await reopened.drain()).remaining,["a"]);
 fail=false;
 assert.deepEqual((await reopened.drain()).uploaded,["a"]);
 assert.equal(ids.size,0);
 assert.equal(sent,1);
});
