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
