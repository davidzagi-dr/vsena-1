import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mergeRecords} from './offline-record-merge.mjs';
const base={projects:[{id:'a',name:'A'},{id:'b',name:'B'}],clients:[],invoices:[]};
test('different project edits merge',()=>{const l=structuredClone(base),r=structuredClone(base);l.projects[0].name='L';r.projects[1].name='R';assert.deepEqual(mergeRecords(base,l,r).projects.map(x=>x.name),['L','R']);});
test('same project conflict stops',()=>{const l=structuredClone(base),r=structuredClone(base);l.projects[0].name='L';r.projects[0].name='R';assert.throws(()=>mergeRecords(base,l,r),/SYNC_CONFLICT/);});
test('deletion versus edit stops',()=>{const l=structuredClone(base),r=structuredClone(base);l.projects.shift();r.projects[0].name='R';assert.throws(()=>mergeRecords(base,l,r),/SYNC_CONFLICT/);});
test('independent financial edits require review',()=>{const l=structuredClone(base),r=structuredClone(base);l.invoices.push({id:'i',number:'001'});r.invoices.push({id:'j',number:'001'});assert.throws(()=>mergeRecords(base,l,r),/SYNC_CONFLICT/);});
test('independent client additions merge',()=>{const l=structuredClone(base),r=structuredClone(base);l.clients.push({id:'c'});r.clients.push({id:'d'});assert.deepEqual(mergeRecords(base,l,r).clients.map(x=>x.id),['d','c']);});

for(const key of ['calendarTasks','shoppingList','expenses']){
 test(key+' merges offline additions from two devices',()=>{const b={[key]:[]},l={[key]:[{id:'phone'}]},r={[key]:[{id:'pc'}]};assert.deepEqual(mergeRecords(b,l,r)[key].map(x=>x.id),['pc','phone']);});
 test(key+' preserves conflict for same record',()=>{const b={[key]:[{id:'a',value:0}]},l={[key]:[{id:'a',value:1}]},r={[key]:[{id:'a',value:2}]};assert.throws(()=>mergeRecords(b,l,r),/SYNC_CONFLICT/);});
}

test('independent edits of the same project and client converge in both directions',()=>{
 const b={projects:[{id:'p',notes:'old',objectLocation:'A',measurements:[{width:3}]}],
  clients:[{id:'c',phone:'123',email:'a@example.invalid'}]};
 const l=structuredClone(b),r=structuredClone(b);
 l.projects[0].objectLocation='B';r.projects[0].notes='new';
 l.clients[0].phone='456';r.clients[0].email='b@example.invalid';
 const result=mergeRecords(b,l,r);
 assert.deepEqual(result,mergeRecords(b,r,l));
 assert.deepEqual(result.projects[0],{...b.projects[0],notes:'new',objectLocation:'B'});
 assert.deepEqual(result.clients[0],{id:'c',phone:'456',email:'b@example.invalid'});
 result.projects[0].measurements[0].width=7;
 assert.equal(b.projects[0].measurements[0].width,3);
});
test('selecting individual conflicts retains independent edits and explicit clears',()=>{
 const wrap=x=>({projects:[{id:'p',...x}]});
 const b=wrap({name:'A',notes:'old',objectLocation:'A',deadline:'2026-12-20'});
 const l=wrap({name:'B',notes:'mine',objectLocation:'',deadline:'2026-12-20'});
 const r=wrap({name:'C',notes:'theirs',objectLocation:'A',deadline:'2026-12-25'});
 assert.throws(()=>mergeRecords(b,l,r),/SYNC_CONFLICT/);
 assert.throws(()=>mergeRecords(b,l,r,true,()=>undefined),/Izberi/);
 assert.deepEqual(mergeRecords(b,l,r,true,f=>f.key==='name'?'mine':'theirs'),
  wrap({name:'B',notes:'theirs',objectLocation:'',deadline:'2026-12-25'}));
 assert.equal(mergeRecords(b,l,r,true).projects[0].deadline,'2026-12-25');
});
test('structural edits, new ID collisions and invalid field types still stop',()=>{
 const wrap=x=>({projects:[{id:'p',...x}]});
 for(const change of [{measurements:[1]},{client:'c'},{status:'Zaključeno'},{deadline:{}},{notes:null}]){
  assert.throws(()=>mergeRecords(wrap({}),wrap({name:'B'}),wrap(change)),/SYNC_CONFLICT/);
 }
 assert.throws(()=>mergeRecords({projects:[]},wrap({name:'A'}),wrap({notes:'B'})),/SYNC_CONFLICT/);
});
