// Ob vsakem skupnem izrisu se gumbi menija zamenjajo.
(() => {
 const nav = document.getElementById('nav');
 const app = document.getElementById('app');
 if (!nav || !app) return;
 if(!matchMedia('(max-width:900px)').matches)return;
 const more = document.createElement('dialog');
 more.id = 'mobile-more';
 more.setAttribute('aria-label', 'Več možnosti');
 const close = document.createElement('button');
 close.textContent = 'Zapri';
 close.onclick = () => more.close();
 const menu = document.createElement('div');
 more.append(close, menu);
 document.body.append(more);
 const trigger = document.createElement('button');
 trigger.innerHTML = '<span class="emoji" aria-hidden="true">•••</span>Več';
 trigger.setAttribute('aria-haspopup', 'dialog');
 const actions=document.createElement('div');
 more.append(actions);
 trigger.onclick = () => {
  actions.replaceChildren();
  if(window.kamenPush?.openPanel){
   const push=document.createElement('button');push.type='button';push.textContent='Obvestila';
   push.onclick=()=>{more.close();window.kamenPush.openPanel();};actions.append(push);
  }
  for(const action of document.querySelectorAll('#zag-logout')){
   const copy=document.createElement('button');
   copy.textContent=action.textContent;
   copy.disabled=action.disabled;
   copy.onclick=()=>{more.close();if(action.isConnected)action.click();};
   actions.append(copy);
  }
  more.showModal();
 };
 const connection=document.createElement('div');
 connection.className='kz-connection';connection.setAttribute('role','status');
 nav.before(connection);
 const status=document.getElementById('zag-live-status');
 function network(){
  const offline=!navigator.onLine;
  const sync=status?.textContent||'Preverjam povezavo …';
  const text=offline?(sync.includes('spremembe čakajo')?'Brez interneta · spremembe čakajo na prenos':'Brez interneta · Gmail in oblak čakata'):sync;
  if(connection.textContent!==text)connection.textContent=text;
  connection.dataset.ok=String(!offline&&sync.startsWith('✓'));
 }
 if(status)new MutationObserver(network).observe(status,{childList:true,subtree:true,characterData:true});
 window.addEventListener('offline',network);window.addEventListener('online',network);network();
 nav.setAttribute('role','navigation');
 nav.setAttribute('aria-label','Glavni meni');
 function update() {
  const buttons = [...nav.children];
  if (buttons.includes(trigger) || !buttons.length) return;
  menu.replaceChildren();
  document.body.classList.add('kz-mobile');
  const primary = ['home','projects','calendar','gmail'];
  for (const button of buttons) {
   const key = button.getAttribute('onclick')?.match(/^go\('([^']+)'\)$/)?.[1];
   if (primary.includes(key)) {
    button.style.order = primary.indexOf(key);
    button.querySelector('.emoji')?.setAttribute('aria-hidden','true');
    continue;
   }
   const item = document.createElement('button');
   item.textContent = button.textContent;
   item.onclick = () => { more.close(); button.click(); };
   menu.append(item);
   button.classList.add('mobile-secondary');
  }
  trigger.style.order = 4;
  nav.append(trigger);
  const projects = page === 'projects' || page === 'completed-projects';
  const current = projects || page.startsWith('project-') ? 1 : page === 'home' ? 0 : page === 'calendar' ? 2 : page === 'gmail' ? 3 : 4;
  for (const button of nav.children) {
   if (button.style.order === String(current)) button.setAttribute('aria-current','page');
   else button.removeAttribute('aria-current');
  }
  if (projects) {
   const switcher = document.createElement('div');
   switcher.className = 'mobile-project-links';
   for (const [key,label] of [['projects','Aktivni'],['completed-projects','Zaključeni']]) {
    const button = document.createElement('button');
    button.textContent = label;
    button.setAttribute('aria-pressed',String(page === key));
    button.onclick = () => go(key);
    switcher.append(button);
   }
   app.prepend(switcher);
  }
  const detail = app.querySelector('.project-detail');
  if (!detail || page !== 'project-detail') return;
  const project = db.projects.find(p => p.id === selectedProjectId);
  if (!project) return;
  const client = db.clients.find(c => c.id === project.client);
  const links = document.createElement('div');
  links.className = 'mobile-project-links';
  function link(label,href) {
   const a = document.createElement('a');
   a.textContent = label;
   a.href = href;
   a.rel = 'noopener noreferrer';
   if (href.startsWith('https:')) a.target = '_blank';
   links.append(a);
  }
  const phone = String(client?.phone || '').replace(/[ ().-]/g,'');
  if (/^\+?\d{3,15}$/.test(phone)) link('Pokliči stranko','tel:'+phone);
  if (project.objectLocation?.trim()) link('Pot do objekta','https://www.google.com/maps/dir/?api=1&destination='+encodeURIComponent(project.objectLocation));
  const offers = db.offers.filter(o => o.sourceProjectId === project.id);
  const invoices = db.invoices.filter(i => i.sourceProjectId === project.id || offers.some(o => o.id && o.id === i.sourceOfferId));
  for (const [type,label,records] of [['offers','Ponudba',offers],['invoices','Račun',invoices]]) {
   for (const record of records) {
    const button = document.createElement('button');
    button.textContent = label+' '+(record.number || '– osnutek');
    button.onclick = () => openDoc(type,record.id);
    links.append(button);
   }
  }
  if (links.childElementCount) detail.before(links);
 }
 new MutationObserver(update).observe(nav,{childList:true});
 update();
})();

// Keep the shared form and its handlers. Only change how the phone presents it.
(()=>{
 const app=document.getElementById('app');
 if(!app||!matchMedia('(max-width:900px)').matches)return;
 const element=(tag,text)=>{
  const el=document.createElement(tag);
  if(text!=null)el.textContent=text;
  return el;
 };
 const button=(label,action)=>{
  const b=element('button',label);
  b.type='button';b.onclick=action;return b;
 };
 let selected='';
 function calendar(){
  const grid=app.querySelector('[ondblclick*="editCalendarTask"]')?.parentElement;
  if(!grid||grid.classList.contains('phone-month'))return;
  const today=new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Ljubljana'});
  if(!selected.startsWith(calendarMonth+'-'))selected=today.startsWith(calendarMonth+'-')?today:calendarMonth+'-01';
  const actions=grid.parentElement.previousElementSibling;
  actions.classList.add('phone-month-actions');
  const reset=actions.querySelector('[onclick="calendarToday()"]');
  if(reset)reset.onclick=()=>{
   selected=new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Ljubljana'});
   calendarMonth=selected.slice(0,7);render();
  };
  grid.classList.add('phone-month');
  grid.parentElement.nextElementSibling?.classList.add('phone-calendar-help');
  const list=element('section'),days=new Map();
  list.className='phone-day';list.setAttribute('aria-live','polite');
  grid.parentElement.after(list);
  function show(date){
   selected=date;
   for(const [key,{pick}] of days)pick.setAttribute('aria-pressed',String(key===date));
   const records=days.get(date).records;
   list.replaceChildren(element('strong',dateFmt(date)),button('＋ Dodaj za ta dan',()=>editCalendarTask(null,date)));
   if(!records.length)list.append(element('p','Ni opravil ali projektov.'));
   for(const record of records)list.append(record.cloneNode(true));
  }
  for(const cell of grid.querySelectorAll('[ondblclick]')){
   const day=cell.querySelector('b').textContent;
   const date=calendarMonth+'-'+day.padStart(2,'0');
   const records=[...cell.querySelectorAll('button')];
   const pick=button(day,()=>show(date));
   pick.className='phone-pick';pick.dataset.date=date;
   pick.setAttribute('aria-label',dateFmt(date)+', število vnosov: '+records.length);
   if(date===today)pick.setAttribute('aria-current','date');
   if(records.length)pick.append(element('small',String(records.length)));
   cell.removeAttribute('ondblclick');cell.removeAttribute('title');
   cell.replaceChildren(pick);days.set(date,{pick,records});
  }
  show(selected);
 }
 function documents(){
  const table=app.querySelector('.tablewrap table:has(select[aria-label="Spremeni status"])');
  if(!table||table.classList.contains('phone-docs'))return;
  table.classList.add('phone-docs');
  const bar=element('div'),query=element('input'),state=element('select'),count=element('output');
  bar.className='phone-filters';query.type='search';query.placeholder='Številka ali stranka';
  query.setAttribute('aria-label','Poišči dokument');
  state.setAttribute('aria-label','Filtriraj po statusu');
  const clean=s=>s.toLocaleLowerCase('sl').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim();
  const rows=[...table.tBodies[0].rows].map(row=>{
   const status=row.querySelector('select');
   if(page==='offers'&&status.options[0]?.value==='')status.options[0].textContent='Brez oznake';
   return {row,status:status.value||'Brez oznake',text:clean(row.cells[0].textContent+' '+row.cells[1].textContent)};
  });
  state.add(new Option('Vsi statusi',''));
  for(const value of new Set(rows.map(r=>r.status)))state.add(new Option(value,value));
  function filter(){
   const q=clean(query.value);let n=0;
   for(const r of rows){
    r.row.hidden=!r.text.includes(q)||!!state.value&&r.status!==state.value;
    if(!r.row.hidden)n++;
   }
   count.textContent=n?'Prikazano '+n+' od '+rows.length:'Ni zadetkov.';
  }
  query.oninput=state.onchange=filter;
  bar.append(query,state,count);table.parentElement.before(bar);filter();
 }
 function contacts(){
  for(const row of app.querySelectorAll('[data-client-search]')){
   const cell=row.cells?.[2];if(!cell||cell.querySelector('a'))continue;
   const number=cell.textContent.replace(/[ ().-]/g,'');
   if(!/^\+?\d{3,15}$/.test(number))continue;
   const link=element('a','Pokliči · '+cell.textContent);
   link.href='tel:'+number;
   link.onclick=link.onkeydown=e=>e.stopPropagation();
   cell.replaceChildren(link);
  }
 }
 let itemObserver;
 function lineLabels(){
  for(const row of app.querySelectorAll('#itemrows .invoicerows')){
   if(row.querySelector('.phone-caption'))continue;
   row.querySelector('input[aria-label=Opis]')?.setAttribute('placeholder','Opis storitve ali izdelka');
   const inputs=[...row.querySelectorAll('input')].slice(1);
   inputs.forEach((field,index)=>{
    const label=element('small',field.getAttribute('aria-label'));
    label.className='phone-caption';label.setAttribute('aria-hidden','true');
    label.style.gridColumn=String(index+1);
    row.append(label);
   });
   row.querySelector('button')?.setAttribute('aria-label','Odstrani postavko');
  }
 }
 function update(){
  itemObserver?.disconnect();
  const items=app.querySelector('#itemrows');
  if(items){
   lineLabels();
   itemObserver=new MutationObserver(lineLabels);
   itemObserver.observe(items,{childList:true});
  }
  if(page==='calendar')calendar();
  if(page==='clients')contacts();
  if(page==='offers'||page==='invoices')documents();
 }
 new MutationObserver(update).observe(app,{childList:true});
 update();
})();
