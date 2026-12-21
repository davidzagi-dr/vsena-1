import test from 'node:test';
import assert from 'node:assert/strict';
import * as engine from '../supabase/functions/poslovna-obvestila/rules.js';
import {closedPlan,desktopNotifier} from './offline-desktop-notifier.mjs';
import {replaceSchedule} from './desktop-schedule.cjs';
const date='2026-12-21',at=Date.parse('2026-12-21T07:00Z'),now=at-86400000;
const task={kind:'task',event_date:date,id:'secret'};
test('Ljubljana reminders group by time and kind and respect rule offsets, scope and exclusions',()=>{
 const plan=closedPlan([task,{...task,id:'second'},{...task,kind:'project',event_date:'2026-12-24'},
 {...task,kind:'invoice',event_date:'2026-12-20'},{...task,kind:'backup'},{...task,event_date:'2027-04-04'}],engine.defaults,new Map(),engine,now);
 assert.deepEqual(plan.map(r=>[r.kind,r.at,r.keys.length]),[['task',at,2],['project',at,1],['invoice',at,1]]);
 assert.deepEqual(closedPlan([task],engine.defaults,new Map([[plan[0].keys[0],now]]),engine,now),[]);
 const rules=structuredClone(engine.defaults);rules.task.enabled=false;
 assert.deepEqual(closedPlan([task],rules,new Map(),engine,now),[]);
});
test('spring gap rolls forward, autumn repeated time occurs once',()=>{
 const rules=structuredClone(engine.defaults);rules.task.time='02:30';
 for(const [event_date,expected] of [['2027-03-28','2027-03-28T01:00Z'],['2027-10-31','2027-10-31T00:30Z']]){
  assert.equal(closedPlan([{...task,event_date}],rules,new Map(),engine,Date.parse(event_date)-86400000)[0].at,Date.parse(expected));
 }
});
test('explicit opt-in, OS confirmation and encrypted receipt across restart',async()=>{
 let snapshot,shown=0,time=now;
 const open=()=>desktopNotifier({engine,now:()=>new Date(time),session:{restore:async()=>snapshot,persist:async data=>{snapshot={data};},close:async()=>{}},
  events:()=>[task],desktop:{closedSupported:true,show:async()=>{shown++;return true;},clear:async()=>{}}});
 const n=await open();await n.call({action:'desktop-toggle'});
 assert.deepEqual(await n.planExit([task]),[]);
 await n.call({action:'after-exit',value:true});
 assert.deepEqual(await n.planExit([task]),[{kind:'task',at}]);
 assert.equal(snapshot.data.scheduled,undefined);
 await n.confirmExit();await n.close();time=at+3000;
 const next=await open();await next.tick();assert.equal(shown,0);
 await next.call({action:'desktop-toggle'});assert.equal((await next.call({action:'settings'})).afterExit,false);
});
test('OS receives only bounded anonymous times and kinds, errors are reported',async()=>{
 const options={platform:'win32',root:'C:\\Windows',now,run:async(exe,args,opts)=>{
  assert.equal(opts.shell,false);assert.equal(opts.env.KZ_REMINDERS,JSON.stringify([{kind:2,at}]));
  assert.match(Buffer.from(args.at(-1),'base64').toString('utf16le'),/AddToSchedule/);
  return {stdout:'OK:1'};
 }};
 assert.equal(await replaceSchedule([{kind:'task',id:'secret',at}],options),true);
 await assert.rejects(replaceSchedule([{kind:'task',at:now}],options));
 await assert.rejects(replaceSchedule([{kind:'unknown',at}],options));
 await assert.rejects(replaceSchedule(Array(65).fill({kind:'task',at}),options));
 await assert.rejects(replaceSchedule([],{...options,run:async()=>({stdout:'OK:1'})}));
});
test('a reminder cancelled at app startup is still due after a late unlock',async()=>{
 let snapshot={data:{enabled:true,afterExit:true,scheduled:[['task/secret/2026-12-21',at]]}},shown=0;
 const n=await desktopNotifier({engine,now:()=>new Date(at+60000),events:()=>[task],
  session:{restore:async()=>snapshot,persist:async data=>{snapshot={data};},close:async()=>{}},
  desktop:{closedSupported:true,cutoff:async()=>at-60000,show:async()=>{shown++;return true;},clear:async()=>{}}});
 await n.tick();assert.equal(shown,1);await n.close();
});

test('locked relaunch leaves the OS schedule intact until an unlocked controller takes over',async t=>{
 const {scheduleLifecycle}=await import('./desktop-schedule.cjs');
 const fs=await import('node:fs/promises'),path=await import('node:path');
 const dir=await fs.mkdtemp(path.join((await import('node:os')).tmpdir(),'kz-notice-'));
 t.after(()=>fs.rm(dir,{recursive:true,force:true}));
 const file=path.join(dir,'scheduled-notices.flag'),calls=[];
 let fail=false;
 const open=()=>scheduleLifecycle(file,{now:()=>now,replace:async rows=>{
  calls.push(rows);if(fail)throw Error('OS denied');
 }});
 const first=open();
 assert.equal(await first.takeover(),now);assert.deepEqual(calls,[]);
 const rows=[{kind:'task',at}];
 await first.submit(rows);
 assert.equal(await fs.readFile(file,'utf8'),'1');
 const locked=open();await locked.submit([]);
 assert.deepEqual(calls,[rows]);
 const next=open();fail=true;
 await assert.rejects(next.takeover(),/OS denied/);
 assert.equal(await fs.readFile(file,'utf8'),'1');
 fail=false;
 assert.deepEqual(await Promise.all([next.takeover(),next.takeover()]),[now,now]);
 assert.deepEqual(calls,[rows,[],[]]);
 await assert.rejects(fs.access(file),{code:'ENOENT'});
});

// Construct real WinRT XML and ScheduledToastNotification objects in Windows
// PowerShell. Substitute an in-memory sink BEFORE execution, never submit to OS.
test('Windows builds real scheduled toast objects without delivering them',{skip:process.platform!=='win32'},async()=>{
 const {execFile}=await import('node:child_process');
 const {promisify}=await import('node:util');
 const run=async(exe,args,opts)=>{
  const raw=Buffer.from(args.at(-1),'base64').toString('utf16le');
  const fixture=raw.replace(/^\$n=\[Windows\.UI\.Notifications\.ToastNotificationManager\]::CreateToastNotifier.*$/m,`
$n=[pscustomobject]@{Setting='Enabled';Items=[System.Collections.ArrayList]::new()}
$n | Add-Member ScriptMethod GetScheduledToastNotifications {return $this.Items.ToArray()}
$n | Add-Member ScriptMethod RemoveFromSchedule {param($old) $this.Items.Remove($old)}
$n | Add-Member ScriptMethod AddToSchedule {param($toast)
 if($toast.DeliveryTime -le [DateTimeOffset]::Now){throw 'Past delivery time'}
 if($toast.Content.GetXml() -notmatch 'kamenZAGI'){throw 'Invalid toast XML'}
 [void]$this.Items.Add($toast)
}
`);
  assert.doesNotMatch(fixture,/CreateToastNotifier/);
  // Only constant stage names are emitted, never reminder data.
  const traced=fixture.split('\n').map((line,i)=>{
   const stage=['$ErrorActionPreference','Import-Module','$PSModuleAutoLoadingPreference','$n | Add-Member','[Windows.','$n=[pscustomobject]','Clear-KamenSchedule','foreach($item','$xml=','$toast=','$n.AddToSchedule','$actual=','Write-Output'].find(x=>line.trim().startsWith(x));
   return stage ? `[Console]::Error.WriteLine('stage ${i} ${stage}')\n${line}` : line;
  }).join('\n');
  const encoded=Buffer.from(traced,'utf16le').toString('base64');
  const pending=promisify(execFile)(exe,[...args.slice(0,-1),encoded],opts);
  pending.child.stdin?.end();
  return pending;
 };
 const start=Date.now()+3600000;
 const plan=['task','project','important','invoice','deadline'].map((kind,i)=>({kind,at:start+i*60000}));
 for(const rows of [plan,plan.slice(0,1),[]])assert.equal(await replaceSchedule(rows,{run}),true);
});
test('Windows keeps 64 scheduled groups and rejects impossible dates before applying offsets',()=>{
 const rows=Array.from({length:25},(_,i)=>new Date(now+(i+1)*86400000).toISOString().slice(0,10))
  .flatMap(event_date=>['deadline','task','important'].map(kind=>({id:'subject',kind,event_date})));
 assert.equal(closedPlan(rows,engine.defaults,new Map(),engine,now).length,64);
 const invalid={kind:'project',id:'invalid',event_date:'2027-02-31'};
 assert.deepEqual(closedPlan([invalid],engine.defaults,new Map(),engine,Date.parse('2027-02-15')),[]);
});
