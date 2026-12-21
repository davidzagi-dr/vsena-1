const maxAge=90*86400000;
const idOK=id=>typeof id==='string'&&/^[a-z0-9_-]{1,128}$/i.test(id);
export function desktopEvents(data,backup,clock){
 const events=[];
 const add=(kind,id,event_date)=>{if(idOK(id)&&typeof event_date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(event_date))events.push({kind,id,event_date});};
 for(const p of data.projects??[])if(p.status!=='Zaključeno'){
  add('project',p.id,p.deadline);add('deadline',p.id,p.deadline);
 }
 for(const t of data.calendarTasks??[])add(t.important===true||t.important==='true'?'important':'task',t.id,t.date);
 for(const i of data.invoices??[])if(i.number&&!i.voidedAt&&['Poslano','Zamuda'].includes(i.status))add('invoice',i.id,i.dueDate||i.due);
 const serviceCheckFailed=/^Povezave Google Drive trenutno ni mogoče preveriti\./.test(backup?.backupError||'');
 const failed=backup?.backupFailed??(!!backup?.backupError&&!serviceCheckFailed);
 if(failed&&!backup.running)add('backup','zagorc',clock.date);
 return events;
}

export async function desktopNotifier({session,events,desktop,engine,now=()=>new Date()}){
 const {defaults,validRules,localClock,due}=engine;
 const scope=crypto.randomUUID();
 const saved=(await session.restore())?.data;
 let rules=validRules(saved?.rules)?saved.rules:structuredClone(defaults);
 let enabled=saved?.enabled===true, delivered=new Map(Array.isArray(saved?.delivered)?saved.delivered:[]);
 let afterExit=saved?.afterExit===true;
 let pending=[];
 const openedAt=desktop.closedSupported&&desktop.cutoff?await desktop.cutoff():now().getTime();
 for(const [key,at] of saved?.scheduled??[])if(at<=openedAt)delivered.set(key,at);
 // Consume once so a cancelled future reminder cannot be mistaken for a
 // delivered one on a subsequent unlock.
 if(saved?.scheduled?.length)await session.persist({enabled,rules,afterExit,delivered:[...delivered]}, {},0);
 let closed=false,tail=Promise.resolve();
 const serial=fn=>{const task=tail.then(async()=>{if(!closed)return fn();});tail=task.catch(()=>{});return task;};
 const store=async(next={})=>{
  const state={enabled,rules,afterExit,delivered:[...delivered],...next};
  await session.persist(state,{},0);
  ({enabled,rules,afterExit}=state);
  delivered=new Map(state.delivered);
 };
 const clear=()=>Promise.resolve(desktop.clear(scope));
 return {
  async call(body){
   switch(body.action){
    case 'settings':return {rules:structuredClone(rules),active:enabled,...(desktop.closedSupported?{afterExit}: {})};
    case 'after-exit':return serial(async()=>{
     if(!desktop.closedSupported||!enabled||typeof body.value!=='boolean')throw Error('Najprej vključi namizna obvestila.');
     await store({afterExit:body.value});
    });
    case 'preferences':
     if(!validRules(body.rules))throw Error('Preveri nastavitve obvestil.');
     return serial(()=>store({rules:structuredClone(body.rules)}));
    case 'desktop-toggle':return serial(async()=>{await store({enabled:!enabled,afterExit:false});if(!enabled)await clear();return {active:enabled};});
    case 'test':return serial(async()=>{
     if(!enabled)throw Error('Najprej vključi obvestila na tej napravi.');
     if(!await desktop.show(scope,'test',''))throw Error('Windows trenutno ne more prikazati obvestila.');
    });
    default:throw Error('Neznana nastavitev.');
   }
  },
  tick:()=>serial(async()=>{
   if(!enabled)return;
   const time=now(),clock=localClock(time),at=time.getTime();
   const recent=[...delivered].filter(([,v])=>Number.isFinite(v)&&v>=at-maxAge);
   const seen=new Map(recent);
   const candidates=await events(clock,rules,time);
   const stillOpen=new Set(candidates.filter(ev=>ev.kind==='invoice').map(ev=>'invoice/'+ev.id+'/'+ev.event_date));
   let count=0;
   try{
    for(const event of candidates){
     const key=due(event,rules,clock);
     if(closed||count>=4)break;
     // Keep an occurrence recorded while the same overdue invoice remains open.
     // Other receipts age out after 90 days; their events will no longer be due.
     if(!key||seen.has(key)||(event.kind==='invoice'&&delivered.has(key)))continue;
     if(!await desktop.show(scope,event.kind,event.id))break;
     seen.set(key,at);count++;
    }
   }finally{
    // close() waits for this tick before closing the encrypted session.
    // Preserve earlier OS confirmations even if a later IPC call rejects.
    for(const [key,value] of delivered)if(stillOpen.has(key)&&!seen.has(key))seen.set(key,value);
    if(count||(!closed&&seen.size!==delivered.size))await store({delivered:[...seen]});
   }
  }),
  listen(fn){return desktop.listen((token,kind,id)=>{if(!closed&&enabled&&token===scope)fn(kind,id);});},
  planExit:items=>serial(async()=>{
   pending=enabled&&afterExit&&desktop.closedSupported?closedPlan(items,rules,delivered,engine,now().getTime()):[];
   return pending.map(({kind,at})=>({kind,at}));
  }),
  confirmExit:()=>serial(()=>store({scheduled:pending.flatMap(r=>r.keys.map(key=>[key,r.at]))})),
  async flush(){await tail;},
  async close(){closed=true;await clear().catch(()=>{});await tail;await session.close();}
 };
}

// Resolve civil time in Ljubljana even if the device uses a different zone.
// In a spring gap use the first valid minute. In autumn use the first occurrence.
function reminderTime(date,time,localClock){
 const wall=Date.parse(date+'T'+time+':00Z');
 for(const offset of [120,60]){
  const at=wall-offset*60000,c=localClock(new Date(at));
  if(c.date===date&&c.time===time)return at;
 }
 return Date.parse(date+'T01:00:00Z');
}
export function closedPlan(events,rules,delivered,engine,now,limit=64){
 const groups=new Map(),cache=new Map();
 for(const event of events){
  const {kind,event_date}=event,rule=rules[kind];
  if(!rule?.enabled||kind==='backup'||!/^\d{4}-\d{2}-\d{2}$/.test(event_date)||
     !Number.isFinite(Date.parse(event_date))||new Date(event_date).toISOString().slice(0,10)!==event_date)continue;
  const delta=kind==='invoice'?rule.days+1:-rule.days;
  const date=new Date(Date.parse(event_date)+delta*86400000).toISOString().slice(0,10);
  const slot=date+' '+rule.time;
  if(!cache.has(slot))cache.set(slot,reminderTime(date,rule.time,engine.localClock));
  const at=cache.get(slot);
  if(at<=now+30000||at>now+30*86400000)continue;
  const key=engine.due(event,rules,engine.localClock(new Date(at)));
  if(!key||delivered.has(key))continue;
  const tag=kind+'/'+at;
  if(!groups.has(tag))groups.set(tag,{kind,at,keys:[]});
  groups.get(tag).keys.push(key);
 }
 return [...groups.values()].sort((a,b)=>a.at-b.at).slice(0,limit);
}
