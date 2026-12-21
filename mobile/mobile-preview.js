(() => {
 const native=window.Capacitor?.isNativePlatform?.();
 const state=document.documentElement.dataset;
 if(!window.isSecureContext||!crypto.subtle||!window.indexedDB||!navigator.locks){
  state.mobileOffline='unsupported';
  const notice=document.createElement('p');notice.setAttribute('role','alert');notice.className='mobile-compat';
  notice.textContent='Na tej napravi varno shranjevanje ni na voljo. Uporabi najnovejši Safari ali Chrome. Ne vnašaj poslovnih podatkov.';
  document.body.prepend(notice);
  return;
 }
 if(native){state.mobileOffline='bundled';return;}
 if(!navigator.serviceWorker){state.mobileOffline='no-worker';return;}
 navigator.serviceWorker.register('./mobile-sw.js',{scope:'./'}).then(()=>navigator.serviceWorker.ready)
  .then(()=>{state.mobileOffline='ready';},()=>{state.mobileOffline='failed';});
})();

// Ob vsakem skupnem izrisu se gumbi menija zamenjajo.
(() => {
 const nav = document.getElementById('nav');
 const app = document.getElementById('app');
 if (!nav || !app) return;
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
  for(const action of document.querySelectorAll('.sidefoot button[data-session-action]')){
   const copy=document.createElement('button');
   copy.textContent=action.textContent;
   copy.disabled=action.disabled;
   copy.onclick=()=>{more.close();if(action.isConnected)action.click();};
   actions.append(copy);
  }
  more.showModal();
 };
 nav.setAttribute('role','navigation');
 nav.setAttribute('aria-label','Glavni meni');
 function update() {
  const buttons = [...nav.children];
  if (buttons.includes(trigger) || !buttons.length) return;
  menu.replaceChildren();
  const primary = ['home','projects','calendar'];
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
  trigger.style.order = 3;
  nav.append(trigger);
  const projects = page === 'projects' || page === 'completed-projects';
  const current = projects || page.startsWith('project-') ? 1 : page === 'home' ? 0 : page === 'calendar' ? 2 : 3;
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
