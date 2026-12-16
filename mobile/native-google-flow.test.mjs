import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createNativeGoogleFlow} from './native-google-flow.mjs';

const authority='https://auth-sandbox.example.test',callback='https://link-sandbox.example.test';
const pkceURL=redirect=>authority+'/auth/v1/authorize?'+new URLSearchParams({
 provider:'google',redirect_to:redirect,code_challenge:'a'.repeat(43),code_challenge_method:'s256'
});
function fixture(){
 let onLink=null;
 const actions=[];
 const flow=createNativeGoogleFlow({authOrigin:authority,callbackOrigin:callback,
  app:{async addListener(type,fn){assert.equal(type,'appUrlOpen');onLink=fn;actions.push('listened');
   return {async remove(){onLink=null;actions.push('removed');}};}},
  browser:{async open({url}){actions.push('opened');state.url=url;},
   async close(){actions.push('closed');}},
 });
 const state={flow,actions,url:null,receive:url=>onLink?.({url})};
 return state;
}
async function untilOpened(state){
 for(let attempt=0;!state.url&&attempt<40;attempt++)await new Promise(resolve=>setTimeout(resolve,2));
 assert.ok(state.url);
 return new URL(state.url).searchParams.get('redirect_to');
}
test('native adapter listens before opening system browser and confirms approval before returning',async()=>{
 const state=fixture();
 const promise=state.flow.signIn({begin:pkceURL,async exchangeAndApprove(code){
  state.actions.push('exchange');assert.equal(code,'test-auth-code');
  return {userId:'approved-staging-user'};
 }});
 const redirect=await untilOpened(state);
 state.receive(redirect.replace(callback,'https://different.example.test')+'&code=test-auth-code');
 assert.deepEqual(state.actions,['listened','opened']);
 state.receive(redirect+'&code=test-auth-code');
 state.receive(redirect+'&code=test-auth-code');
 assert.deepEqual(await promise,{userId:'approved-staging-user'});
 assert.deepEqual(state.actions,['listened','opened','exchange','removed','closed']);
});
test('native adapter never returns a profile on denied approval or cancellation; stale URL is ignored',async()=>{
 const state=fixture();
 const first=assert.rejects(state.flow.signIn({begin:pkceURL,async exchangeAndApprove(){
  throw Error('Uporabnik ni odobren.');
 }}),/ni odobren/);
 const redirect=await untilOpened(state);
 state.receive(redirect+'&code=test-auth-code');
 await first;
 state.url=null;
 let exchanges=0;
 const second=assert.rejects(state.flow.signIn({begin:pkceURL,async exchangeAndApprove(){exchanges++;}}),/prekinjena/);
 const newer=await untilOpened(state);
 state.receive(redirect+'&code=test-auth-code');
 await assert.rejects(state.flow.signIn({begin:pkceURL,async exchangeAndApprove(){exchanges++;}}),/že poteka/);
 assert.equal(state.flow.cancel(),true);
 await second;
 state.receive(newer+'&code=test-auth-code');
 assert.equal(exchanges,0);
 assert.equal(state.flow.cancel(),false);
});
test('cancellation while subscribing avoids opening the browser altogether',async()=>{
 let subscribe, browserOpened=false,removed=false;
 const flow=createNativeGoogleFlow({authOrigin:authority,callbackOrigin:callback,
  app:{addListener(){return new Promise(resolve=>{subscribe=resolve;});}},
  browser:{async open(){browserOpened=true;}},
 });
 const result=assert.rejects(flow.signIn({begin:pkceURL,exchangeAndApprove:()=>{throw Error('Not expected');}}),/prekinjena/);
 assert.equal(flow.cancel(),true);
 subscribe({async remove(){removed=true;}});
 await result;
 assert.equal(removed,true);
 assert.equal(browserOpened,false);
});

test('browser opening failure releases the listener and permits a fresh approved login',async()=>{
 let listener, attempts=0, removals=0, closes=0, url;
 const flow=createNativeGoogleFlow({authOrigin:authority,callbackOrigin:callback,
  app:{async addListener(type,fn){listener=fn;return {async remove(){listener=null;removals++;}};}},
  browser:{async open(options){if(++attempts===1)throw Error('Browser unavailable');url=options.url;},
   async close(){closes++;}},
 });
 let exchanges=0;
 const auth={begin:pkceURL,async exchangeAndApprove(code){exchanges++;return code;}};
 await assert.rejects(flow.signIn(auth),/^Error: Mobilne Google prijave ni mogoče začeti\.$/);
 assert.equal(attempts,1);
 assert.equal(listener,null);
 assert.equal(removals,1);
 assert.equal(exchanges,0);
 const next=flow.signIn(auth);
 for(let i=0;!url&&i<40;i++)await new Promise(resolve=>setTimeout(resolve,2));
 assert.ok(url);
 listener({url:new URL(url).searchParams.get('redirect_to')+'&code=fresh-test-code'});
 assert.equal(await next,'fresh-test-code');
 assert.equal(exchanges,1);
 assert.equal(removals,2);
 assert.equal(closes,2);
});
