import test from 'node:test';
import assert from 'node:assert/strict';
import {mergeRecords} from './offline-record-merge.mjs';
for(const key of ['offers','invoices']){
 const doc=(id,number,amount=10)=>({id,number,amount});
 test(key+' merges independent documents and unnumbered drafts',()=>{
  const base={[key]:[]},local={[key]:[doc('a','001-26'),doc('c','')]},remote={[key]:[doc('b','002-26'),doc('d','')]};
  assert.equal(mergeRecords(base,local,remote)[key].length,4);
 });
 test(key+' rejects duplicate numbers including leading zeros',()=>{
  const base={[key]:[]},local={[key]:[doc('a','0001-26')]},remote={[key]:[doc('b','001-26')]};
  for(const prefer of [false,true])assert.throws(()=>mergeRecords(base,local,remote,prefer),/duplicate-number/);
 });
 test(key+' rejects concurrent edits to same document even with local preference',()=>{
  const base={[key]:[doc('a','001-26')]},local={[key]:[doc('a','001-26',20)]},remote={[key]:[doc('a','001-26',30)]};
  for(const prefer of [false,true])assert.throws(()=>mergeRecords(base,local,remote,prefer),/SYNC_CONFLICT/);
 });
}
