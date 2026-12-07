import {test} from 'node:test';
import assert from 'node:assert/strict';
import {openAuthenticatedBusinessBridge} from './offline-authenticated-business-bridge.mjs';
test('business bridge pulls before saving and strips local attachment metadata',async()=>{
 let remote={data:{projects:[],clients:[],offers:[],invoices:[],calendarTasks:[],shoppingList:[],expenses:[]},revision:0},stored,online=true,writes=0;
 const client={auth:{async getUser(){return {data:{user:{id:'u'}}};}},from(table){return {select(){return this;},eq(key,id){assert.equal(id,table==='app_users'?'u':'windows-test');return this;},async maybeSingle(){return {data:{user_id:'u'}};},async single(){return {data:structuredClone(remote)};}};},async rpc(name,args){assert.equal(args.p_id,'windows-test');assert.equal(args.p_revision,remote.revision);remote={data:structuredClone(args.p_data),revision:remote.revision+1};writes++;return {data:remote.revision};}};
 const events=new EventTarget();
 const bridge=await openAuthenticatedBusinessBridge({client,userId:'u',session:{async restore(){return stored;},async persist(data,baseline,revision){stored=structuredClone({data,baseline,revision});},async close(){}},online:()=>online,events,timers:{setInterval(){return 1;},clearInterval(){}}});
 assert.equal(writes,0);const next=bridge.data;for(const key of Object.keys(next))next[key].push({id:key});
 assert.deepEqual(bridge.data.projects,[]);
 online=false;await bridge.save({...next,previewPhotos:[{id:'local'}],previewPhotoDeletes:['old']});
 online=true;events.dispatchEvent(new Event('online'));await bridge.close();
 assert.equal(writes,1);assert.deepEqual(remote.data,next);
});

test('business bridge publishes incoming remote changes without duplicate notifications',async()=>{
 let remote={data:{projects:[],clients:[],offers:[],invoices:[],calendarTasks:[],shoppingList:[],expenses:[]},revision:0},stored,online=true,writes=0,tick,updates=[];
 const client={auth:{async getUser(){return {data:{user:{id:'u'}}};}},from(table){return {select(){return this;},eq(key,id){assert.equal(id,table==='app_users'?'u':'windows-test');return this;},async maybeSingle(){return {data:{user_id:'u'}};},async single(){return {data:structuredClone(remote)};}};},async rpc(name,args){assert.equal(args.p_id,'windows-test');assert.equal(args.p_revision,remote.revision);remote={data:structuredClone(args.p_data),revision:remote.revision+1};writes++;return {data:remote.revision};}};
 const events=new EventTarget();
 const bridge=await openAuthenticatedBusinessBridge({client,userId:'u',session:{async restore(){return stored;},async persist(data,baseline,revision){stored=structuredClone({data,baseline,revision});},async close(){}},online:()=>online,events,onData:data=>updates.push(data),timers:{setInterval(fn){tick=fn;return 1;},clearInterval(){}}});
 assert.equal(updates.length,1);
 remote={data:{...remote.data,projects:[{id:'remote-project'}]},revision:1};
 events.dispatchEvent(new Event('online'));
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(writes,0);assert.equal(updates.length,2);
 await bridge.close();
 assert.deepEqual(updates[1].projects,[{id:'remote-project'}]);
});
