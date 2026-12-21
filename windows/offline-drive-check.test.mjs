import test from 'node:test';
import assert from 'node:assert/strict';
import {driveStatus,checkRestore,lastNightlySlot} from './offline-drive-check.mjs';
import {mobileMailbox} from './offline-mobile-mail.mjs';

test('Ljubljana backup schedule across both clock changes and before the next run',()=>{
 for(const [now,slot] of [
  ['2026-03-29T00:59Z','2026-03-28T01:00Z'],
  ['2026-03-29T01:00Z','2026-03-29T01:00Z'],
  ['2026-03-30T00:00Z','2026-03-30T00:00Z'],
  ['2026-10-25T01:30Z','2026-10-25T00:00Z'],
  ['2026-10-26T00:30Z','2026-10-25T00:00Z'],
  ['2026-10-26T01:00Z','2026-10-26T01:00Z']
 ])assert.equal(lastNightlySlot(new Date(now)),Date.parse(slot));
});
test('status distinguishes stale, unconfirmed, active, failed and disconnected copies',()=>{
 const status=extra=>driveStatus({connected:true,lastSuccessAt:'2026-12-19T01:30Z',...extra},new Date('2026-12-20T08:00Z'));
 assert.match(status({}),/predvidenem/);
 assert.doesNotMatch(status({lastSuccessAt:'2026-12-20T01:01Z'}),/predvidenem/);
 assert.match(status({lastSuccessAt:'invalid'}),/ni potrjena/);
 assert.match(status({running:true}),/poteka/);
 assert.match(status({backupFailed:true}),/ni uspelo/);
 assert.match(status({needsReconnect:true}),/Ponovno poveži/);
 assert.throws(()=>status({connected:undefined}));
});
const counts={clients:1,projects:1,offers:1,invoices:1,trash:0};
const first={ok:true,stamp:'2026-12-20T01:00Z',counts,total:7,checked:5};
const last={...first,checked:7};
test('trial rejects skipped batches, changed versions, changed counts and incomplete reports',async()=>{
 for(const pair of [
  [{...first,stamp:'fixture'}],[{...first,checked:7}], [first,{...last,stamp:'2026-12-21T01:00Z'}],
  [first,{...last,counts:{...counts,clients:2}}],[first,{...last,total:8,checked:8}],
  [{...first,counts:{}}],[first,{...last,ok:false}],[first,{...last,checked:5}]
 ])await assert.rejects(checkRestore(async()=>pair.shift(),()=>{},()=>true),/poročilo|spremenila/);
});
test('leaving the panel stops further verification and suppresses a stale result',async()=>{
 let active=true,calls=0;
 const result=await checkRestore(async()=>{calls++;active=false;return first;},()=>{},()=>active);
 assert.equal(result,null);assert.equal(calls,1);
});
test('isolated phone backup interface allows no upload, schedule, connection or write',async()=>{
 const build={kind:'isolated',config:{origin:'http://127.0.0.1:8000',publishableKey:'sb_publishable_test'},
  policy:{integrationBuild:true,stagingOrigins:[]}};
 let calls=0;
 const channel=mobileMailbox(build,{client:{},userId:'a'},async()=>{calls++;});
 for(const action of ['backup','connect','scheduled','restore','delete'])
  await assert.rejects(channel.drive({action},'test'),/ni dovoljeno/);
 await assert.rejects(channel.drive({action:'restore-trial',start:5},'test'),/Neveljaven/);
 assert.equal(calls,0);
});
