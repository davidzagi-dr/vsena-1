const test=require('node:test');
const assert=require('node:assert/strict');
const {openGoogleLoopback}=require('./google-loopback.cjs');
test('Google callback accepts a single code on localhost only',async()=>{
 const flow=await openGoogleLoopback({timeoutMs:5000});
 try{
 const u=new URL(flow.redirectTo);assert.equal(u.hostname,'127.0.0.1');
 assert.equal((await fetch(flow.redirectTo+'?code=a&code=b')).status,400);
 assert.equal((await fetch(new URL('/other?code=a',u))).status,400);
 assert.equal((await fetch(flow.redirectTo+'?code=synthetic-code')).status,200);
 assert.equal(await flow.result,'synthetic-code');
 }finally{flow.close();}
});
test('Google callback cancellation rejects pending login',async()=>{
 const flow=await openGoogleLoopback();flow.close();await assert.rejects(flow.result,/preklicana/);
});
test('Google callback expires',async()=>{
 const flow=await openGoogleLoopback({timeoutMs:20});await assert.rejects(flow.result,/potekla/);
});
test('Google cancellation in the browser completes the pending login immediately',async()=>{
 const flow=await openGoogleLoopback();
 try{
  assert.equal((await fetch(flow.redirectTo+'?error=access_denied')).status,200);
  await assert.rejects(flow.result,/preklicana/);
 }finally{flow.close();}
});
