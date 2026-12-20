import {controller} from './mobile-reminders.mjs';
import {labels} from './offline-notification-rules.mjs';

export async function connectReminders(open,adapter){
 const cap=window.Capacitor;
 if(!cap?.isNativePlatform?.()||!cap.isPluginAvailable?.('LocalNotifications'))return;
 const session=await open();
 let control;
 try{control=await controller(cap.Plugins.LocalNotifications,session,()=>adapter.data);}
 catch(error){await session.close();throw error;}
 const box=document.createElement('details');
 box.id='mobile-reminders';
 box.innerHTML=`<summary>Opomniki po zaprtju aplikacije</summary>
 <p>Telefon hrani urnik za naslednjih 30 dni. Na zaklenjenem zaslonu ni poslovnih podatkov. Ure veljajo za Slovenijo. Sistem lahko prikaz zamakne.</p>
 <form><fieldset><legend>Izberi obvestila in uro</legend></fieldset>
 <button type="submit">Vključi opomnike</button>
 <button type="button">Izključi opomnike</button></form>
 <p role="status"></p>`;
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
 function state(){
  const {enabled}=control.settings();
  apply.textContent=enabled?'Shrani nastavitve':'Vključi opomnike';
  off.hidden=!enabled;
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
 const refresh=()=>run(control.refresh());
 const mount=()=>{
  const agenda=document.getElementById('mobile-agenda');
  if(agenda&&agenda.nextElementSibling!==box)agenda.after(box);
 };
 new MutationObserver(mount).observe(document.getElementById('app'),{childList:true});
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)void refresh();});
 setInterval(()=>{if(!document.hidden)void refresh();},3600000);
 state();mount();void refresh();
 return {refresh,flush:control.flush};
}
