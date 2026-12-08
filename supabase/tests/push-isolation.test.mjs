import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import test from 'node:test';
import {due,defaults,localClock,validRules} from '../functions/poslovna-obvestila/rules.js';

const endpoint='https://fcm.googleapis.com/fcm/send/fixture';
const fixtureOrigin='https://local-backend.example.invalid';

test('calendar deadlines use Slovenian time and strict independent personal preferences',()=>{
 const first=localClock(new Date('2026-03-29T05:30:00Z'));
 assert.deepEqual(first,{date:'2026-03-29',time:'07:30'});
 assert.deepEqual(localClock(new Date('2026-10-25T07:00:00Z')),{date:'2026-10-25',time:'08:00'});
 const task={id:'fixture',kind:'important',event_date:'2026-03-30'};
 assert.equal(due(task,defaults,first),null);
 assert.equal(due(task,defaults,{...first,time:'08:00'}),'important/fixture/2026-03-30');
 const rules=structuredClone(defaults);
 rules.important.enabled=false;
 assert.equal(due(task,rules,{...first,time:'09:00'}),null);
 assert.equal(due({...task,kind:'task'},rules,{...first,time:'09:00'}),null);
 assert.equal(due({...task,kind:'task',event_date:first.date},rules,{...first,time:'09:00'}),'task/fixture/2026-03-29');
 assert.equal(due({...task,kind:'invoice',event_date:first.date},rules,{...first,time:'09:00'}),null);
 assert.equal(due({...task,kind:'invoice',event_date:'2026-03-28'},rules,{...first,time:'09:00'}),'invoice/fixture/2026-03-28');
 assert.equal(validRules(rules),true);
 rules.deadline.time='24:00';
 assert.equal(validRules(rules),false);
});

test('Edge settings exercise actual handler with no external network or real users',async t=>{
 const hooks=registerHooks({resolve(specifier,context,next){
  if(specifier.startsWith('npm:@supabase/supabase-js@'))return {shortCircuit:true,
   url:'data:text/javascript,export const createClient = (...args) => globalThis.fixturePushClient(...args)'};
  if(specifier.startsWith('npm:web-push@'))return {shortCircuit:true,
   url:'data:text/javascript,export default Object.freeze({})'};
  return next(specifier,context);
 }});
 const original=globalThis.Deno;
 t.after(()=>{hooks.deregister();globalThis.Deno=original;delete globalThis.fixturePushClient;});
 t.mock.method(globalThis,'fetch',()=>{throw Error('Network forbidden');});
 let handler;
 globalThis.Deno={env:{get:key=>key==='SUPABASE_URL'?fixtureOrigin:'fixture-secret'},serve(fn){handler=fn;}};
 const rows=new Map([['a',{...defaults,task:{enabled:false,days:2,time:'08:20'}}]]);
 const writes=[];
 let endpointReads=0;
 globalThis.fixturePushClient=url=>{
  assert.equal(url,fixtureOrigin);
  return {auth:{async getUser(jwt){return {data:{user:{id:jwt}}};}},
   async rpc(name){assert.equal(name,'zagorc_push_vapid');return {data:{publicKey:'fixture-public'}};},
   from(table){
    let selector;
    return {select(){return this;},eq(col,val){selector=[col,val];return this;},
     async upsert(row){assert.equal(table,'zagorc_push_preferences');writes.push(row.user_id);rows.set(row.user_id,row.rules);return {data:null};},
     async maybeSingle(){
      const [col,value]=selector;
      if(table==='app_users'){assert.equal(col,'user_id');return {data:['a','b'].includes(value)?{user_id:value}:null};}
      if(table==='zagorc_push_preferences'){assert.equal(col,'user_id');return {data:{rules:rows.get(value)}};}
      assert.deepEqual([table,col,value],['zagorc_push_devices','endpoint',endpoint]);
      endpointReads++;
      return {data:{user_id:'a',active:true}};
     },
    };
   },
  };
 };
 await import('../functions/poslovna-obvestila/index.ts');
 const call=(user,body)=>handler(new Request(fixtureOrigin+'/functions/v1/poslovna-obvestila',{
  method:'POST',headers:{Authorization:'Bearer '+user},body:JSON.stringify(body),
 }));
 const own=await (await call('a',{action:'settings',endpoint})).json();
 assert.deepEqual(own,{rules:rows.get('a'),publicKey:'fixture-public',active:true,occupied:false});
 const other=await (await call('b',{action:'settings',endpoint})).json();
 assert.deepEqual(other,{rules:defaults,publicKey:'fixture-public',active:false,occupied:true});
 assert.equal((await call('pending',{action:'settings',endpoint})).status,403);
 assert.equal((await call('b',{action:'settings',endpoint:'https://example.invalid/fixture'})).status,200);
 assert.equal(endpointReads,2);
 const edited=structuredClone(defaults);
 edited.project={enabled:false,days:5,time:'11:30'};
 assert.equal((await call('b',{action:'preferences',rules:edited})).status,200);
 assert.notDeepEqual(rows.get('a'),edited);
 assert.deepEqual(rows.get('b'),edited);
 assert.deepEqual(writes,['b']);
});
