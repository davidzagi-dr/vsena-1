import {desktopEvents} from './offline-desktop-notifier.mjs';
import {localClock} from './offline-notification-rules.mjs';

export function agenda(data,now=new Date()){
 const clock=localClock(now);
 const groups=[[],[],[]];
 const index=rows=>new Map((rows||[]).map(row=>[row.id,row]));
 const projects=index(data.projects),tasks=index(data.calendarTasks),invoices=index(data.invoices);
 for(const {kind,id,event_date:date} of desktopEvents(data,null,clock)){
  if(kind==='project')continue; // The same project also has a deadline event.
  const stamp=Date.parse(date);
  if(!Number.isFinite(stamp)||new Date(stamp).toISOString().slice(0,10)!==date)continue;
  const days=(stamp-Date.parse(clock.date))/86400000;
  const task=kind==='task'||kind==='important';
  if(days>7||(task&&days<0))continue;
  const item=(task?tasks:kind==='invoice'?invoices:projects).get(id);
  const title=task?item.title:kind==='invoice'?'Račun '+item.number:item.name;
  const label=task?(kind==='important'?'Pomembno':'Opravilo'):kind==='invoice'?'Plačilo':'Rok projekta';
  const time=task&&/^\d\d:\d\d$/.test(item.time)?item.time:'';
  groups[days<0?0:days===0?1:2].push({kind,id,date,title:title||label,label,time});
 }
 for(const rows of groups)rows.sort((a,b)=>a.date.localeCompare(b.date)||
  Number(b.kind==='important')-Number(a.kind==='important')||(a.time||'24:00').localeCompare(b.time||'24:00'));
 return groups;
}

if(typeof document!=='undefined'){
const app=document.getElementById('app');
const panel=document.createElement('section');
panel.id='mobile-agenda';
panel.setAttribute('aria-label','Opomniki');
const names=['Zamude','Danes','Naslednjih 7 dni'];
let selected=null,limit=5,previous='';
function refresh(){
 if(typeof window.zagPreviewFlush!=='function'||page!=='home'||document.querySelector('dialog[open] input[type=password]')){
  panel.remove();panel.replaceChildren();previous='';selected=null;limit=5;return;
 }
 const groups=agenda(db);
 const key=JSON.stringify([groups,selected,limit]);
 if(panel.isConnected&&previous===key)return;
 previous=key;
 const active=selected??(groups[1].length?1:groups[0].length?0:groups[2].length?2:1);
 const rows=groups[active];
 const filters=document.createElement('div');
 const button=(label,action)=>{
  const el=document.createElement('button');el.type='button';el.textContent=label;el.onclick=action;return el;
 };
 names.forEach((name,i)=>{
  const tab=button(name+' ('+groups[i].length+')',()=>{selected=i;limit=5;refresh();panel.querySelector('[aria-pressed=true]').focus();});
  tab.setAttribute('aria-pressed',String(active===i));filters.append(tab);
 });
 panel.replaceChildren(filters);
 for(const row of rows.slice(0,limit)){
  const entry=button(row.title,()=>{
   if(document.querySelector('dialog[open],#overlay,#docForm,#expenseForm,#zg-compose:not([hidden])'))return;
   if(!agenda(db)[active].some(r=>r.id===row.id&&r.kind===row.kind&&r.date===row.date)){refresh();return;}
   if(row.kind==='invoice')openDoc('invoices',row.id);
   else window.kamenPush.openRecord(row.kind,row.id);
  });
  const detail=document.createElement('small');
  const [year,month,day]=row.date.split('-');
  detail.textContent=row.label+' · '+day+'. '+month+'. '+year+(row.time?' ob '+row.time:'');
  entry.prepend(detail);entry.dataset.kind=row.kind;panel.append(entry);
 }
 if(!rows.length){
  const empty=document.createElement('p');empty.textContent='Za to obdobje ni opomnikov.';panel.append(empty);
 }
 if(rows.length>limit)panel.append(button('Pokaži več ('+(rows.length-limit)+')',()=>{limit+=10;refresh();}));
 if(!panel.isConnected)app.prepend(panel);
}
new MutationObserver(refresh).observe(document.getElementById('nav'),{childList:true});
document.addEventListener('close',refresh,true);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh();});
setInterval(()=>{if(!document.hidden&&panel.isConnected)refresh();},60000);
refresh();
}
