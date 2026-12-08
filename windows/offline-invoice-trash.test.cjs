const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
const sharedActions=source.slice(source.indexOf('function invoiceNumberInUse('),source.indexOf('let selectedTrashType='));
function fixture() {
  const db={invoices:[{id:'a',number:'001-26'},{id:'b',number:'002-26'}],trash:[]};
  const alerts=[];
  const ctx=vm.createContext({db,confirm:()=>true,alert:message=>alerts.push(message),save(){},render(){},toast(){},clone:structuredClone});
  vm.runInContext(sharedActions,ctx);
  return {db,ctx,alerts};
}
test('moving an issued invoice to trash and restoring preserves both original numbers',()=>{
  const {db,ctx}=fixture();
  const original=structuredClone(db.invoices);
  ctx.moveToTrash('invoices','a');
  assert.deepEqual(db.invoices,[original[1]]);
  assert.deepEqual(db.trash[0].data,original[0]);
  ctx.restoreFromTrash('invoices','a');
  assert.deepEqual(db.invoices,original);
  assert.equal(db.trash.length,0);
});
test('a legacy collision on restore leaves both documents available for review',()=>{
  const {db,ctx,alerts}=fixture();
  ctx.moveToTrash('invoices','a');
  db.invoices[0].correctionHistory=[{original:{number:'0001-26'}}];
  ctx.restoreFromTrash('invoices','a');
  assert.equal(db.trash.length,1);
  assert.equal(db.invoices.length,1);
  assert.ok(alerts[0].includes('podvojeno'));
});
