import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import engineMain from './desktop-notifications.cjs';
import {desktopEvents,desktopNotifier} from './offline-desktop-notifier.mjs';
import * as engine from '../supabase/functions/poslovna-obvestila/rules.js';

const now=()=>new Date('2026-12-08T10:00:00Z');
const data={
 projects:[{id:'p1',deadline:'2026-12-08'},{id:'completed',status:'Zaključeno',deadline:'2026-12-08'}],
 calendarTasks:[{id:'task1',date:'2026-12-08'},{id:'important1',important:true,date:'2026-12-09'}],
 invoices:[
  {id:'i1',status:'Poslano',number:'1',dueDate:'2026-12-07'},
  {id:'none',status:'Poslano',due:'2026-12-07'},
  {id:'i2',status:'Plačano',number:'2',due:'2026-12-07'},
  {id:'i3',status:'Zamuda',number:'3',voidedAt:'2026-12-06',due:'2026-12-07'}],
};
test('selects only current business events, including failed and non-running backups',()=>{
 const clock=engine.localClock(now());
 assert.deepEqual(desktopEvents(data,{backupError:'failure',running:false},clock).map(x=>[x.kind,x.id]),[
  ['project','p1'],['deadline','p1'],['task','task1'],['important','important1'],['invoice','i1'],['backup','zagorc'],
 ]);
 assert.equal(desktopEvents(data,{backupError:'failure',running:true},clock).length,5);
});

test('native wrapper accepts fixed messages only and discards stale activation',async()=>{
 const notices=[],activated=[];
 const native=engineMain.desktopNotificationWindow({supported:()=>true,activate:(...a)=>activated.push(a),create:options=>{
  const n=Object.assign(new EventEmitter(),{options,show(){this.emit('show');},close(){this.emit('close');}});notices.push(n);return n;
 }});
 const scope=crypto.randomUUID();
 assert.equal(await native.show(scope,'invoice','../../external'),false);
 assert.equal(await native.show(scope,'custom','fixture'),false);
 assert.equal(await native.show(scope,'invoice','fixture'),true);
 assert.deepEqual(notices[0].options,{title:'Zapadel neplačan račun',body:'Odpri zapis v aplikaciji kamenZAGI.'});
 notices[0].emit('click');notices[0].emit('click');
 assert.deepEqual(activated,[[scope,'invoice','fixture']]);
 await native.show(scope,'test','');
 native.clear();
 notices[1].emit('click');
 assert.equal(activated.length,1);
});

test('personal opt-in, suppression, separate storage and deduplication survive controller restart',async()=>{
 const bags={};
 const session=key=>({
  async restore(){return bags[key];},
  async persist(data){bags[key]={data:structuredClone(data)};},
  async close(){},
 });
 const shown=[];
 let forward;
 const desktop={
  async show(...a){shown.push(a);return true;}, async clear(){},listen(f){forward=f;return ()=>{};}
 };
 const open=key=>desktopNotifier({desktop,engine,now,session:session(key),events:c=>desktopEvents(data,null,c)});
 let a=await open('a');
 await a.tick();assert.equal(shown.length,0);
 const rules=structuredClone(engine.defaults);
 for(const rule of Object.values(rules))rule.enabled=false;
 rules.project.enabled=true;
 rules.invoice.enabled=true;
 await a.call({action:'preferences',rules});
 await a.call({action:'desktop-toggle'});
 await Promise.all([a.tick(),a.tick()]);
 assert.deepEqual(shown.map(x=>x.slice(1)),[['project','p1'],['invoice','i1']]);
 const selected=[];
 a.listen((...ids)=>selected.push(ids));
 forward('unrelated','project','p1');
 forward(...shown[0]);
 assert.deepEqual(selected,[['project','p1']]);
 await a.close();
 forward(...shown[1]);
 assert.equal(selected.length,1);
 a=await open('a');await a.tick();assert.equal(shown.length,2);
 const b=await open('b');await b.tick();assert.equal(shown.length,2);
 assert.equal((await b.call({action:'settings'})).active,false);
 assert.equal((await a.call({action:'settings'})).rules.important.enabled,false);
 assert.equal((await b.call({action:'settings'})).rules.important.enabled,true);
 await a.close();await b.close();
});

test('delivery refused by the OS remains eligible for retry',async()=>{
 let count=0,snapshot;
 const desktop={async show(){return ++count>1;},async clear(){}};
 const session={async restore(){return snapshot;},async persist(data){snapshot={data};},async close(){}};
 const notifier=await desktopNotifier({desktop,engine,now,session,events:()=>[{kind:'task',id:'retry',event_date:'2026-12-08'}]});
 await notifier.call({action:'desktop-toggle'});
 await notifier.tick();assert.deepEqual(snapshot.data.delivered,[]);
 await notifier.tick();assert.equal(snapshot.data.delivered[0][0],'task/retry/2026-12-08');
 await notifier.close();
});

test('controller can persist and recover through the real encrypted session adapter',async()=>{
 const {createOfflineSession}=await import('./offline-session.mjs');
 const records=new Map();
 const create=()=>createOfflineSession('desktop-notifications:fixture-user','fixture-vault-password',async()=>({
  getItem:key=>records.get(key),setItem:(key,value)=>records.set(key,value),close(){},
 }),async()=>async()=>{});
 const desktop={async clear(){}};
 const open=async()=>desktopNotifier({desktop,engine,now,session:await create(),events:()=>[]});
 const first=await open();
 const rules=structuredClone(engine.defaults);
 rules.important={enabled:false,days:59,time:'23:47'};
 await first.call({action:'preferences',rules});
 await first.call({action:'desktop-toggle'});
 await first.close();
 const raw=[...records.values()].join('');
 assert.match(raw,/"ciphertext"/);
 assert.doesNotMatch(raw,/23:47|important|enabled/);
 const second=await open();
 assert.deepEqual(await second.call({action:'settings'}),{rules,active:true});
 await second.close();
});

test('clearing one account scope leaves another scope active, and native creation errors are retryable',async()=>{
 const notices=[],activated=[];
 let fail=true;
 const native=engineMain.desktopNotificationWindow({supported:()=>true,activate:(...a)=>activated.push(a),create:()=>{
  if(fail)throw Error('OS unavailable');
  const n=Object.assign(new EventEmitter(),{show(){this.emit('show');},close(){this.emit('close');}});notices.push(n);return n;
 }});
 const a=crypto.randomUUID(),b=crypto.randomUUID();
 assert.equal(await native.show(a,'project','p1'),false);
 fail=false;
 assert.equal(await native.show(a,'project','p1'),true);
 assert.equal(await native.show(b,'project','p2'),true);
 native.clear(a);
 notices[0].emit('click');notices[1].emit('click');
 assert.deepEqual(activated,[[b,'project','p2']]);
});

test('explicit tray hide keeps notification timers active; restore and quit use normal window operations',()=>{
 const calls=[];let destroyed=false;
 const win={isDestroyed:()=>destroyed,isMinimized:()=>true,
  webContents:{isDestroyed:()=>false,setBackgroundThrottling:value=>calls.push(['throttle',value])},
  hide:()=>calls.push('hide'),show:()=>calls.push('show'),restore:()=>calls.push('restore'),
  focus:()=>calls.push('focus'),close:()=>calls.push('close')};
 const bg=engineMain.backgroundNotificationWindow(win);
 bg.hide();bg.restore();bg.quit();
 assert.deepEqual(calls,[['throttle',false],'hide','restore','show','focus',['throttle',true],'close']);
 destroyed=true;bg.hide();bg.restore();bg.quit();
 assert.equal(calls.length,7);
});

test('after IPC interruption only the unconfirmed notice is retried on restart',async()=>{
 let snapshot,interrupted=false;
 const shown=[];
 const open=()=>desktopNotifier({engine,now,
  session:{restore:async()=>snapshot,persist:async data=>{snapshot={data};},close:async()=>{}},
  events:()=>['one','two'].map(id=>({kind:'task',id,event_date:'2026-12-08'})),
  desktop:{clear:async()=>{},show:async(_scope,_kind,id)=>{
   if(id==='two'&&!interrupted){interrupted=true;throw Error('IPC interrupted');}
   shown.push(id);return true;
  }}});
 const a=await open();
 await a.call({action:'desktop-toggle'});
 await assert.rejects(a.tick(),/IPC interrupted/);
 await a.close();
 const b=await open();await b.tick();await b.close();
 assert.deepEqual(shown,['one','two']);
});

test('closing during OS confirmation persists receipt before locking and stops remaining notices',async()=>{
 let confirm,started;
 const ready=new Promise(resolve=>{started=resolve;});
 const calls=[];
 const controller=await desktopNotifier({engine,now,
  session:{restore:async()=>({data:{enabled:true}}),persist:async data=>calls.push(data.delivered[0][0]),close:async()=>calls.push('locked')},
  events:()=>['one','two'].map(id=>({kind:'task',id,event_date:'2026-12-08'})),
  desktop:{clear:async()=>{},show:async(_scope,_kind,id)=>{
   calls.push(id);started();return new Promise(resolve=>{confirm=resolve;});
  }}});
 const tick=controller.tick();await ready;
 const closing=controller.close();confirm(true);
 await Promise.all([tick,closing]);
 assert.deepEqual(calls,['one','task/one/2026-12-08','locked']);
});
