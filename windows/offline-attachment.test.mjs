import test from "node:test";
import assert from "node:assert/strict";
import {sealAttachment,openAttachment} from "./offline-attachment.mjs";
test("attachment roundtrip and authentication",async()=>{
 const pass="test-password-1234",metadata={name:"test.pdf",projectId:"p1"},blob=new Blob([new Uint8Array([0,255,42])],{type:"application/pdf"});
 const record=await sealAttachment("a","file1",pass,metadata,blob);
 const result=await openAttachment("a","file1",pass,record);
 assert.deepEqual(result.metadata,metadata);
 assert.equal(result.blob.type,blob.type);
 assert.deepEqual(new Uint8Array(await result.blob.arrayBuffer()),new Uint8Array([0,255,42]));
 await assert.rejects(openAttachment("b","file1",pass,record));
 await assert.rejects(openAttachment("a","file2",pass,record));
 await assert.rejects(openAttachment("a","file1","wrong-password-123",record));
 const changed=record.ciphertext.slice(0);new Uint8Array(changed)[0]^=1;
 await assert.rejects(openAttachment("a","file1",pass,{...record,ciphertext:changed}));
});
