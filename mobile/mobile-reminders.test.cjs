const assert=require('node:assert/strict');
module.exports=async t=>{
 const {controller,plan,reconcile}=await import('./www/mobile-reminders.mjs');
 const {defaults}=await import('./www/offline-notification-rules.mjs');
 const now=Date.parse('2026-03-27T18:00Z');
 const task={id:'secret',title:'Private',date:'2026-03-29'};
 const fixture=()=>({calendarTasks:[task,{...task,id:'second'}]});
 function fake(){
  let data,permission='prompt',asked=0,scheduled=0;
  const ids=new Set([42]);
  const plugin={
   checkPermissions:async()=>({display:permission}),
   requestPermissions:async()=>{asked++;return {display:permission};},
   getPending:async()=>({notifications:[...ids].map(id=>({id}))}),
   schedule:async({notifications})=>{scheduled++;for(const row of notifications)ids.add(row.id);},
   cancel:async({notifications})=>{for(const row of notifications)ids.delete(row.id);}
  };
  const session={restore:async()=>({data}),persist:async d=>{data=structuredClone(d);}};
  return {plugin,ids,permit:p=>permission=p,counts:()=>[asked,scheduled],open:(read,clock=()=>now)=>controller(plugin,session,read,clock)};
 }
 await t.test('Ljubljana DST, privacy, grouped times, cancelled and paid records',()=>{
  const data=fixture();
  data.invoices=[{number:'001',id:'paid',due:'2026-03-29',status:'Plačano'}];
  data.projects=[{id:'done',deadline:'2026-03-31',status:'Zaključeno'}];
  data.calendarTasks.push({...task,date:'2026-04-30'},{...task,date:'2026-02-31'});
  const rows=plan(data,defaults,now);
  assert.equal(rows.length,1);
  assert.equal(rows[0].schedule.at.toISOString(),'2026-03-29T06:00:00.000Z');
  assert.equal(rows[0].isExactNotification,false);
  const close=rows[0].schedule.at.getTime()-15000;
  assert.deepEqual(plan(data,defaults,close),[]);
  assert.deepEqual(plan(data,defaults,close,new Set([rows[0].id])),rows);
  assert.doesNotMatch(JSON.stringify(rows),/Private|secret|second|001/);
  const rules=structuredClone(defaults);
  rules.task.time='02:30';
  assert.equal(plan(data,rules,now)[0].schedule.at.toISOString(),'2026-03-29T01:00:00.000Z');
  rules.task.enabled=false;
  assert.deepEqual(plan(data,rules,now),[]);
 });
 await t.test('no implicit permission, denied opt-in and explicit retry',async()=>{
  const f=fake(),c=await f.open(fixture);
  await c.refresh();assert.deepEqual(f.counts(),[0,0]);
  await c.apply(true,defaults);assert.equal(c.settings().enabled,false);
  assert.deepEqual(f.counts(),[1,0]);
  f.permit('granted');await c.apply(true,defaults);
  assert.deepEqual(f.counts(),[1,1]);
  f.permit('denied');await c.refresh();assert.deepEqual([...f.ids],[42]);
  assert.deepEqual(f.counts(),[1,1]);
 });
 await t.test('revocation removes cancelled slots across restart but keeps earlier history',async()=>{
  for(const manual of [false,true]){
   const f=fake();f.permit('granted');
   const data={calendarTasks:[task,{...task,id:'later',date:'2026-03-30'}]};
   let time=now;
   const open=()=>f.open(()=>data,()=>time);
   const c=await open();
   await c.apply(true,defaults);
   const [first,later]=c.agenda();
   const tap=slot=>({actionId:'tap',notification:{id:1400000000+slot.at/60000}});
   time=first.at+1000;
   f.permit('denied');
   const message=manual?await c.apply(true,defaults):await c.refresh();
   assert.match(message,/blokirana/);
   assert.deepEqual([...f.ids],[42]);
   assert.deepEqual(c.agenda(),[first]);
   time=later.at+1000;
   const reopened=await open();
   assert.deepEqual(reopened.agenda(),[first]);
   assert.deepEqual(reopened.tapped(tap(later)),[]);
   assert.deepEqual(reopened.tapped(tap(first)),first.records);
   assert.deepEqual(f.counts(),[Number(manual),1]);
  }
 });
 await t.test('permission restored before the deadline schedules the cancelled slot again once',async()=>{
  const f=fake();f.permit('granted');
  const c=await f.open(fixture);
  await c.apply(true,defaults);
  const original=c.agenda();
  f.permit('denied');await c.refresh();
  f.permit('granted');await c.refresh();await c.refresh();
  assert.deepEqual(c.agenda(),original);
  assert.deepEqual(f.counts(),[0,2]);
 });
 await t.test('relaunch, concurrent refresh, changed date, delete and switch off',async()=>{
  const data=fixture(),f=fake();f.permit('granted');
  await (await f.open(()=>data)).apply(true,defaults);
  const c=await f.open(()=>data);
  await Promise.all([c.refresh(),c.refresh()]);
  assert.deepEqual(f.counts(),[0,1]);
  data.calendarTasks=[{...task,date:'2026-03-31'}];await c.refresh();
  assert.equal(f.ids.size,2);assert.deepEqual(f.counts(),[0,2]);
  data.calendarTasks=[];await c.refresh();assert.deepEqual([...f.ids],[42]);
  data.calendarTasks=[task];await c.refresh();
  await c.apply(false,defaults);await (await f.open(fixture)).refresh();
  assert.deepEqual([...f.ids],[42]);
 });
 await t.test('missing system confirmation is not success',async()=>{
  const f=fake();
  f.plugin.schedule=async()=>{};
  await assert.rejects(reconcile(f.plugin,plan(fixture(),defaults,now),async()=>{}),/ni potrdil/);
 });
 await t.test('cold tap resolves only original records still active after unlock',async()=>{
  const data=fixture(),f=fake();f.permit('granted');
  data.invoices=[{id:'bill',number:'004',status:'Zamuda',due:'2026-03-28'}];
  data.projects=[{id:'work',name:'Polica',deadline:'2026-03-29'}];
  const c=await f.open(()=>data);
  await c.apply(true,defaults);
  const {id,schedule}=plan(data,defaults,now)[0];
  const tap={actionId:'tap',notification:{id,title:'Injected',url:'https://invalid.example'}};
  assert.equal(c.tapped(tap),null);
  let time=schedule.at.getTime()+1000;
  const next=await f.open(()=>data,()=>time);
  await next.refresh();
  assert.deepEqual(next.tapped(tap).map(r=>r.id).sort(),['bill','second','secret','work']);
  assert.equal(next.tapped({...tap,actionId:'dismiss'}),null);
  assert.equal(next.tapped({actionId:'tap',notification:{id:42}}),null);
  data.projects[0].status='Zaključeno';data.invoices[0].status='Plačano';
  data.calendarTasks=[{...task,date:'2026-04-04'},{...task,id:'new'}];
  assert.deepEqual(next.tapped(tap),[]);
  time+=8*86400000;
  assert.equal(next.tapped(tap),null);
 });
 await t.test('combine all kinds before limiting phone slots, preserve late records and report overflow',async()=>{
  const data={calendarTasks:[],projects:[],invoices:[]},rules=structuredClone(defaults);
  rules.project.days=0;
  rules.important.days=0;rules.important.time='09:00';
  for(let n=1;n<=29;n++){
   const date=new Date(now+n*86400000).toISOString().slice(0,10);
   data.calendarTasks.push({id:'t'+n,date},{id:'i'+n,date,important:true});
   data.projects.push({id:'p'+n,deadline:date});
  }
  const f=fake();f.permit('granted');
  const c=await f.open(()=>data);
  assert.match(await c.apply(true,rules),/brez potrditve: 10/);
  const agenda=c.agenda();
  assert.equal(agenda.length,48);
  assert.deepEqual(agenda[46].records.map(r=>r.id).sort(),['p24','t24']);
  assert.equal(agenda[47].records[0].id,'i24');
  data.projects[23].status='Zaključeno';
  assert.deepEqual(c.agenda()[46].records.map(r=>r.id),['t24']);
  f.permit('denied');await c.refresh();
  assert.deepEqual(c.agenda(),[]);
 });
 await t.test('only confirmed recent records remain visible after restart and expire after a week',async()=>{
  const f=fake();f.permit('granted');
  const c=await f.open(fixture);
  await c.apply(true,defaults);
  let time=c.agenda()[0].at+1000;
  const restarted=await f.open(fixture,()=>time);
  await restarted.refresh();
  assert.equal(restarted.agenda()[0].records.length,2);
  time+=7*86400000;
  assert.deepEqual(restarted.agenda(),[]);
 });
};
