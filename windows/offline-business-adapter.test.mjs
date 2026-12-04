import test from 'node:test';
import assert from 'node:assert/strict';
import {openBusinessAdapter} from './offline-business-adapter.mjs';
function fake(){let snapshot=null,fail=false;return {restore:async()=>snapshot,persist:async(data,baseline,revision)=>{if(fail)throw Error('disk');snapshot=structuredClone({data,baseline,revision});},fail:v=>{fail=v;}};}
test('business records restore after reopening',async()=>{const s=fake();const a=await openBusinessAdapter(s,{projects:[]});const next={projects:[{id:'p1'}],clients:[{id:'c1'}],offers:[{id:'o1'}],invoices:[{id:'i1'}]};await a.save(next);await a.flush();const b=await openBusinessAdapter(s,{});assert.deepEqual(b.data,next);});
test('queued writes capture input and preserve order',async()=>{const s=fake();const a=await openBusinessAdapter(s,{});const next={n:1};const first=a.save(next);next.n=99;const second=a.save({n:2});await Promise.all([first,second]);assert.deepEqual(await s.restore(),{data:{n:2},baseline:null,revision:2});});
test('failed writes are visible and do not advance revision',async()=>{const s=fake();const a=await openBusinessAdapter(s,{n:0});s.fail(true);await assert.rejects(a.save({n:1}),/disk/);await assert.rejects(a.flush(),/disk/);assert.deepEqual(a.data,{n:0});s.fail(false);await a.save({n:2});await a.flush();assert.equal((await s.restore()).revision,1);});
