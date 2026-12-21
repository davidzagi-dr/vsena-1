import {controller,reconcile} from './mobile-reminders.mjs';
import {labels} from './offline-notification-rules.mjs';

export async function connectReminders(open,adapter,profile=false){
 const cap=window.Capacitor;
 if(!cap?.isNativePlatform?.()||!cap.isPluginAvailable?.('LocalNotifications'))return;
 const session=await open();
 let control;
 const plugin=cap.Plugins.LocalNotifications;
 try{
  control=await controller(plugin,session,()=>adapter.data);
  // Only one signed-in profile owns the device queue. Leave other apps' IDs alone.
  if(profile&&!control.settings().enabled)await reconcile(plugin,[]);
 }
 catch(error){await session.close();throw error;}
 const box=document.createElement('details');
 box.id='mobile-reminders';
 box.innerHTML=`<summary>Opomniki po zaprtju aplikacije</summary>
 <p>Telefon hrani do 48 terminov za naslednjih 30 dni. Pretekli termini ne potrjujejo prikaza obvestila. Na zaklenjenem zaslonu ni poslovnih podatkov. Ure veljajo za Slovenijo. Sistem lahko prikaz zamakne.</p>
 <form><fieldset><legend>Izberi obvestila in uro</legend></fieldset>
 <button type="submit">Vključi opomnike</button>
 <button type="button">Izključi opomnike</button></form>
 <p role="status"></p>
 <button type="button" data-refresh>Preveri urnik telefona</button>
 <div data-schedule></div>`;
 const form=box.querySelector('form'),fields=form.querySelector('fieldset');
 const status=box.querySelector('[role=status]'),apply=form.querySelector('[type=submit]'),off=form.querySelector('[type=button]');
 const initial=control.settings().rules;
 for(const kind of ['project','deadline','task','important','invoice']){
  const line=document.createElement('div'),rule=initial[kind];
  const title=labels[kind];
  line.innerHTML=`<label><input type="checkbox" name="${kind}"> ${title}</label>
   <input type="time" required name="${kind}Time" aria-label="Ura – ${title}">
   <label><input type="number" min="0" max="60" required name="${kind}Days"> ${kind==='invoice'?'dni po prvem dnevu zamude':'dni prej'}</label>`;
  fields.append(line);
  form.elements[kind].checked=rule.enabled;
  form.elements[kind+'Time'].value=rule.time;
  form.elements[kind+'Days'].value=rule.days;
 }
 const schedule=box.querySelector('[data-schedule]'),check=box.querySelector('[data-refresh]');
 function renderSchedule(){
  schedule.replaceChildren();
  if(!box.open||!control.settings().enabled)return;
  const format=new Intl.DateTimeFormat('sl-SI',{timeZone:'Europe/Ljubljana',dateStyle:'short',timeStyle:'short'});
  const slots=control.agenda(),now=Date.now();
  for(const past of [false,true]){
   const rows=slots.filter(s=>(s.at<=now)===past);
   if(!rows.length)continue;
   if(past)rows.reverse();
   const section=document.createElement('details'),heading=document.createElement('summary');
   heading.textContent=(past?'Pretekli termini zadnjih 7 dni':'Potrjeni prihodnji termini')+' ('+rows.length+')';
   section.append(heading);
   for(const {at,records} of rows){
    const time=document.createElement('p');time.textContent=format.format(at);section.append(time);
    for(const record of records){
     const button=document.createElement('button');button.type='button';
     button.style.cssText='display:block;width:100%;text-align:left;overflow-wrap:anywhere;white-space:normal';
     button.textContent=labels[record.kind]+' · '+record.title;
     button.onclick=()=>{
      if(!control.agenda().some(slot=>slot.at===at&&slot.records.some(r=>r.id===record.id&&r.kind===record.kind&&r.date===record.date))){
       renderSchedule();toast('Zapis se je spremenil.');return;
      }
      if(record.kind==='invoice')openDoc('invoices',record.id);
      else window.kamenPush.openRecord(record.kind,record.id);
     };
     section.append(button);
    }
   }
   schedule.append(section);
  }
 }
 box.addEventListener('toggle',event=>{if(event.target===box)renderSchedule();});
 function state(){
  const {enabled}=control.settings();
  apply.textContent=enabled?'Shrani nastavitve':'Vključi opomnike';
  off.hidden=check.hidden=!enabled;renderSchedule();
 }
 async function run(task){
  try{status.textContent=await task;}
  catch{status.textContent='Urnik ni potrjen. Preveri dovoljenja in poskusi znova.';box.open=true;}
  state();
 }
 async function change(active){
  const next=control.settings().rules;
  if(active)for(const kind of Object.keys(next)){
   const input=form.elements[kind];
   if(input)next[kind]={enabled:input.checked,time:form.elements[kind+'Time'].value,days:form.elements[kind+'Days'].valueAsNumber};
  }
  fields.disabled=apply.disabled=off.disabled=true;
  try{await run(control.apply(active,next));}
  finally{fields.disabled=apply.disabled=off.disabled=false;}
 }
 form.onsubmit=e=>{e.preventDefault();void change(true);};
 off.onclick=()=>void change(false);
 let closed=false;
 const refresh=()=>closed?Promise.resolve():run(control.refresh());
 check.onclick=async()=>{
  check.disabled=true;
  try{await refresh();}finally{check.disabled=false;}
 };
 const mount=()=>{
  const agenda=document.getElementById('mobile-agenda');
  if(agenda&&agenda.nextElementSibling!==box)agenda.after(box);
 };
 const observer=new MutationObserver(mount);
 const visible=()=>{if(!document.hidden)void refresh();};
 let timer,taps,started=false;
 function start(){
  if(started||closed)return;
  started=true;
  observer.observe(document.getElementById('app'),{childList:true});
  document.addEventListener('visibilitychange',visible);
  timer=setInterval(visible,3600000);
  state();mount();void refresh();
  taps=listenForTaps(plugin,control).catch(()=>toast('Odpiranje opomnikov ni na voljo.'));
 }
 if(!profile)start();
 return {start,refresh,flush:control.flush,
  async disableForLogout(){
   await control.apply(false,control.settings().rules);
   state();
  },
  async close(){
   closed=true;observer.disconnect();clearInterval(timer);
   document.removeEventListener('visibilitychange',visible);box.remove();
   const dispose=await taps;
   if(typeof dispose==='function')await dispose();
   await control.flush();await session.close();
  }
 };
}

// The native bridge retains cold-start taps until the unlocked session subscribes.
// Do not use any route, title or record identifier supplied by the notification.
async function listenForTaps(plugin,control){
 const viewer=document.createElement('dialog');
 viewer.id='mobile-reminder-viewer';
 viewer.setAttribute('aria-label','Zapisi opomnika');
 document.body.append(viewer);
 const queue=[];
 function show(){
  if(!queue.length||document.hidden||viewer.open||!document.getElementById('mobile-agenda')||
   document.querySelector('dialog[open],#overlay,#docForm,#expenseForm,#zg-compose:not([hidden])'))return;
  const event=queue.shift(),records=control.tapped(event);
  if(!records)return;
  const title=document.createElement('h2'),close=document.createElement('button');
  title.textContent='Opomnik';
  close.textContent='Zapri';close.onclick=()=>viewer.close();
  viewer.replaceChildren(title,close);
  if(!records.length){
   const note=document.createElement('p');
   note.textContent='Za ta opomnik ni več aktualnih zapisov.';
   viewer.append(note);
  }
  for(const record of records){
   const button=document.createElement('button');
   const [year,month,day]=record.date.split('-');
   button.textContent=labels[record.kind]+' · '+day+'. '+month+'. '+year+' — '+record.title;
   button.onclick=()=>{
    viewer.close();
    const current=control.tapped(event)?.some(r=>r.id===record.id&&r.kind===record.kind&&r.date===record.date);
    if(!current){toast('Zapis se je spremenil.');return;}
    if(record.kind==='invoice')openDoc('invoices',record.id);
    else window.kamenPush.openRecord(record.kind,record.id);
   };
   viewer.append(button);
  }
  viewer.showModal();
 }
 viewer.addEventListener('close',()=>{if(!viewer.open)viewer.replaceChildren();});
 document.addEventListener('close',show,true);
 document.addEventListener('visibilitychange',show);
 const observer=new MutationObserver(show);observer.observe(document.body,{childList:true,subtree:true});
 const listener=await plugin.addListener('localNotificationActionPerformed',event=>{
  if(!control.tapped(event))return;
  const id=event.notification.id;
  if(!queue.some(e=>e.notification.id===id))queue.push({actionId:'tap',notification:{id}});
  show();
  if(queue.length&&!document.hidden&&!document.querySelector('dialog[open]'))toast('Opomnik te čaka na strani Domov.');
 });
 return async()=>{
  observer.disconnect();document.removeEventListener('close',show,true);
  document.removeEventListener('visibilitychange',show);viewer.remove();
  await listener?.remove?.();
 };
}
