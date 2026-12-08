import test from 'node:test';
import assert from 'node:assert/strict';
import {createGoogleService} from './offline-google-service.mjs';
import desktop from './google-service.cjs';

function fixture(options = {}) {
  let userId = 'owner';
  let accessToken = 'fixture-token';
  const client = {
    auth:{getSession:async()=>({data:{session:{user:{id:userId},access_token:accessToken}}})},
    from(table){
      assert.equal(table,'app_users');
      return {select(){return this;},eq(){return this;},maybeSingle:async()=>{
        if(options.rotateDuringApproval)accessToken='fixture-refreshed-token';
        if(options.switchDuringApproval)userId='other';
        return {data:options.approved===false?null:{user_id:'owner'}};
      }};
    }
  };
  const calls = [];
  const tokens = [];
  const request = async (service,body,token) => {
    calls.push(body.action);
    tokens.push(token);
    if(options.switchAccount)userId='other';
    return desktop.callGoogleService(service,body,token,async (url,init)=>{
      assert.equal(url,'https://hxvwahlwcyztwzomfupy.supabase.co/functions/v1/'+service);
      assert.equal(init.redirect,'error');
      assert.equal(init.headers.Authorization,'Bearer ' + token);
      assert.deepEqual(JSON.parse(init.body),body);
      return Response.json({ok:true});
    });
  };
  return {call:createGoogleService({client,userId,request,online:()=>options.online!==false}),calls,tokens};
}

test('existing Gmail operations and Drive status use the authenticated service',async()=>{
  for(const action of ['list','read','signature','unreadCount','attachment','send','modify','connect','status']){
    assert.deepEqual(await fixture().call('gmail-api',{action}),{ok:true});
  }
  assert.deepEqual(await fixture().call('drive-backup',{action:'status'}),{ok:true});
  await assert.rejects(fixture().call('drive-backup',{action:'backup'}),/Neznano/);
});
test('offline, unapproved and switched accounts receive no Google content',async()=>{
  for(const options of [{online:false},{approved:false},{switchAccount:true}]){
    const t=fixture(options);
    await assert.rejects(t.call('gmail-api',{action:'list'}));
    assert.equal(t.calls.length,options.switchAccount?1:0);
  }
});

test('Gmail request uses the freshest approved account token after rotation',async()=>{
  const t=fixture({rotateDuringApproval:true});
  assert.deepEqual(await t.call('gmail-api',{action:'list'}),{ok:true});
  assert.deepEqual(t.tokens,['fixture-refreshed-token']);
});

test('account changed during approval cannot call the Gmail service',async()=>{
  const t=fixture({switchDuringApproval:true});
  await assert.rejects(t.call('gmail-api',{action:'list'}),/Prijava se je spremenila/);
  assert.deepEqual(t.calls,[]);
});
