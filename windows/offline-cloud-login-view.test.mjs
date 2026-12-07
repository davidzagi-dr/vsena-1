import {test} from 'node:test';
import assert from 'node:assert/strict';
import {bindCloudLogin} from './offline-cloud-login-view.mjs';
function setup(approved){
 let submit,opened=0,signouts=0,cleared=0;
 const form={hidden:false,addEventListener(name,fn){submit=fn;}};
 const password={value:'test'},email={value:'test@example.com'},status={},refresh={};
 const client={auth:{async signInWithPassword(){return {data:{user:{id:'test-user'}}};},async signOut(){signouts++;}},from(){return {select(){return this;},eq(){return this;},async maybeSingle(){return {data:approved?{user_id:'test-user'}:null};}};}};
 bindCloudLogin({createClient:()=>client,openSession:async id=>{assert.equal(id,'test-user');opened++;throw Error('test vault failure');},form,email,password,status,root:{replaceChildren(){cleared++;}},refresh});
 return {run:()=>submit({preventDefault(){}}),form,password,status,refresh,get cleared(){return cleared;},get opened(){return opened;},get signouts(){return signouts;}};
}
test('unapproved login cannot open local vault',async()=>{const t=setup(false);await t.run();assert.equal(t.opened,0);assert.equal(t.password.value,'');assert.equal(t.refresh.disabled,true);assert.equal(t.form.hidden,false);assert.ok(t.signouts>0);assert.equal(t.cleared,1);});
test('approved login with failed vault stays locked',async()=>{const t=setup(true);await t.run();assert.equal(t.opened,1);assert.equal(t.password.value,'');assert.equal(t.refresh.disabled,true);assert.equal(t.form.hidden,false);assert.ok(t.signouts>0);assert.equal(t.cleared,1);});
