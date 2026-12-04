import test from "node:test";
import assert from "node:assert/strict";
import {pendingIndex} from "./offline-pending-index.mjs";
test("pending index survives reopening and deduplicates IDs",async()=>{
 const map=new Map(),storage={getItem:k=>map.get(k),setItem:(k,v)=>map.set(k,v)};
 const pass="test-password-1234",p=pendingIndex(storage,"a",pass);
 await Promise.all([p.add("photo-secret"),p.add("other"),p.add("photo-secret")]);
 const reopened=pendingIndex(storage,"a",pass);
 assert.deepEqual(await reopened.list(),["photo-secret","other"]);
 assert.deepEqual(await pendingIndex(storage,"b",pass).list(),[]);
 assert.ok(!JSON.stringify([...map.values()]).includes("photo-secret"));
 await reopened.remove("photo-secret");
 assert.deepEqual(await reopened.list(),["other"]);
});
