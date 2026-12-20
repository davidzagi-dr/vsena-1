import {desktopEvents,closedPlan} from './offline-desktop-notifier.mjs';
import * as engine from './offline-notification-rules.mjs';

// One anonymous reminder per minute, with stable IDs across cold starts.
const base=1400000000;
const ours=id=>Number.isInteger(id)&&id>=base&&id<base+100000000;
function slotsFor(data,rules,now,pending){
 if(!engine.validRules(rules))throw Error('Preveri nastavitve.');
 const events=desktopEvents(data,null,engine.localClock(new Date(now))).filter(e=>{
  const stamp=Date.parse(e.event_date);
  return Number.isFinite(stamp)&&new Date(stamp).toISOString().slice(0,10)===e.event_date;
 });
 return closedPlan(events,rules,new Map(),engine,now-30000)
  .filter(s=>s.at>now+30000||pending.has(base+Math.floor(s.at/60000)));
}
function schedule(data,rules,now,pending){
 const slots=slotsFor(data,rules,now,pending);
 const links=new Map();
 for(const {at,keys} of slots){
  const id=base+Math.floor(at/60000);
  if(!links.has(id)&&links.size>=48)break;
  links.set(id,[...(links.get(id)||[]),...keys]);
 }
 const rows=[...links.keys()].map(id=>({
  id,title:'kamenZAGI',body:'Preveri opomnike v aplikaciji.',
  schedule:{at:new Date((id-base)*60000)},isExactNotification:false
 }));
 return {rows,links};
}
export function plan(data,rules,now,pending=new Set()){
 return schedule(data,rules,now,pending).rows;
}

const week=7*86400000;
function recent(id,now){
 const at=(id-base)*60000;
 return ours(id)&&at<=now&&at>=now-week;
}

function targets(data,keys){
 const wanted=new Set(keys),seen=new Set(),result=[];
 const index=rows=>new Map((rows||[]).map(r=>[r.id,r]));
 const projects=index(data.projects),tasks=index(data.calendarTasks),invoices=index(data.invoices);
 for(const {kind,id,event_date:date} of desktopEvents(data,null)){
  if(!wanted.delete([kind,id,date].join('/')))continue;
  const item=(kind==='invoice'?invoices:kind==='project'||kind==='deadline'?projects:tasks).get(id);
  const title=kind==='invoice'?'Račun '+item.number:item.title||item.name||engine.labels[kind];
  if(!seen.has(item))result.push({kind,id,date,title});
  seen.add(item);
 }
 return result;
}

export async function reconcile(plugin,rows,wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))){
 const pending=async()=>new Set((await plugin.getPending()).notifications.map(n=>Number(n.id)).filter(ours));
 const have=await pending();
 if(typeof rows==='function')rows=rows(have);
 const want=new Set(rows.map(n=>n.id));
 const remove=[...have].filter(id=>!want.has(id)).map(id=>({id}));
 const add=rows.filter(n=>!have.has(n.id));
 if(remove.length)await plugin.cancel({notifications:remove});
 if(add.length)await plugin.schedule({notifications:add});
 if(!remove.length&&!add.length)return;
 // iOS accepts a request before the notification center has finished adding it.
 for(const delay of [0,100,300,600]){
  if(delay)await wait(delay);
  const actual=await pending();
  if(actual.size===want.size&&[...want].every(id=>actual.has(id)))return;
 }
 throw Error('Telefon ni potrdil urnika.');
}

export async function controller(plugin,session,read,clock=Date.now){
 const saved=(await session.restore())?.data;
 let rules=engine.validRules(saved?.rules)?saved.rules:structuredClone(engine.defaults);
 let enabled=saved?.enabled===true&&engine.validRules(saved.rules);
 let links=new Map(enabled&&Array.isArray(saved.links)?saved.links:[]);
 const persist=(active,next,map)=>session.persist({enabled:active,rules:next,links:[...map]},{},0);
 let tail=Promise.resolve();
 function queue(fn){
  const task=tail.then(fn);
  tail=task.catch(()=>{});
  return task;
 }
 async function refresh(){
  if(!enabled)return 'Opomniki so izklopljeni.';
  if((await plugin.checkPermissions()).display!=='granted'){
   await reconcile(plugin,[]);
   return 'Obvestila so blokirana. Preveri dovoljenja telefona.';
  }
  let rows,next;
  await reconcile(plugin,have=>{
   const now=clock(),batch=schedule(read(),rules,now,have);
   next=new Map([...links].filter(([id])=>recent(id,now)));
   for(const [id,keys] of batch.links)next.set(id,keys);
   rows=batch.rows;
   return rows;
  });
  if(JSON.stringify([...links])!==JSON.stringify([...next])){
   await persist(enabled,rules,next);
   links=next;
  }
  return rows.length?'Načrtovanih terminov na telefonu: '+rows.length+'.':'V naslednjih 30 dneh ni novih terminov.';
 }
 return {
  tapped:event=>{
   const id=event?.notification?.id;
   if(!enabled||event?.actionId!=='tap'||!recent(id,clock()))return null;
   return targets(read(),links.get(id)||[]);
  },
  settings:()=>({enabled,rules:structuredClone(rules)}),
  refresh:()=>queue(refresh),
  apply:(active,next)=>queue(async()=>{
   if(typeof active!=='boolean'||!engine.validRules(next))throw Error('Preveri nastavitve.');
   if(active&&(await plugin.checkPermissions()).display!=='granted'&&
      (await plugin.requestPermissions()).display!=='granted')return 'Dovoljenje ni bilo odobreno.';
   if(!active)await reconcile(plugin,[]);
   const retained=active?links:new Map();
   await persist(active,next,retained);
   links=retained;
   enabled=active;rules=structuredClone(next);
   return refresh();
  }),
  flush:()=>tail
 };
}
