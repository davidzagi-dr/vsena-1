import {test} from 'node:test';
import assert from 'node:assert/strict';
import {bindSyncStatus} from './offline-sync-status.mjs';
test('sync status labels reflect controller states',()=>{
 const attrs={},element={dataset:{},setAttribute(k,v){attrs[k]=v;}};
 const show=bindSyncStatus(element);
 for(const [state,label] of Object.entries({initialized:'Sinhronizirano',synced:'Sinhronizirano',pending:'Čakanje na sinhronizacijo',syncing:'Sinhroniziranje…',offline:'Brez internetne povezave',retry:'Napaka pri sinhronizaciji – ponovni poskus',conflict:'Spremembe zahtevajo pregled'})){
 show(state);assert.equal(element.textContent,label);assert.equal(element.dataset.syncState,state);
 }
 show('unexpected');assert.equal(element.dataset.syncState,'unknown');
 assert.equal(attrs.role,'status');assert.equal(attrs['aria-live'],'polite');
});
