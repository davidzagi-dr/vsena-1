import {desktopEvents,closedPlan} from './offline-desktop-notifier.mjs';
import * as engine from './offline-notification-rules.mjs';

// One anonymous reminder per minute, with stable IDs across cold starts.
const base=1400000000;
const ours=id=>Number.isInteger(id)&&id>=base&&id<base+100000000;
export function plan(data,rules,now,pending=new Set()){
 if(!engine.validRules(rules))throw Error('Preveri nastavitve.');
 const events=desktopEvents(data,null,engine.localClock(new Date(now))).filter(e=>{
  const stamp=Date.parse(e.event_date);
  return Number.isFinite(stamp)&&new Date(stamp).toISOString().slice(0,10)===e.event_date;
 });
 const slots=closedPlan(events,rules,new Map(),engine,now-30000)
  .filter(s=>s.at>now+30000||pending.has(base+Math.floor(s.at/60000)));
 return [...new Set(slots.map(s=>s.at))].slice(0,48).map(at=>({
  id:base+Math.floor(at/60000),title:'kamenZAGI',body:'Preveri opomnike v aplikaciji.',
  schedule:{at:new Date(at)},isExactNotification:false
 }));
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
  let rows;
  await reconcile(plugin,have=>{rows=plan(read(),rules,clock(),have);return rows;});
  return rows.length?'Načrtovanih terminov na telefonu: '+rows.length+'.':'V naslednjih 30 dneh ni novih terminov.';
 }
 return {
  settings:()=>({enabled,rules:structuredClone(rules)}),
  refresh:()=>queue(refresh),
  apply:(active,next)=>queue(async()=>{
   if(typeof active!=='boolean'||!engine.validRules(next))throw Error('Preveri nastavitve.');
   if(active&&(await plugin.checkPermissions()).display!=='granted'&&
      (await plugin.requestPermissions()).display!=='granted')return 'Dovoljenje ni bilo odobreno.';
   if(!active)await reconcile(plugin,[]);
   await session.persist({enabled:active,rules:next},{},0);
   enabled=active;rules=structuredClone(next);
   return refresh();
  }),
  flush:()=>tail
 };
}
