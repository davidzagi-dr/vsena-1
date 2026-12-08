/* Shared settings panel. Authority stays with the authenticated server RPCs. */
window.kamenUsers=(()=>{
 const mounted=new WeakMap();
 function el(tag,text){return Object.assign(document.createElement(tag),{textContent:text});}
 function button(text){return Object.assign(el('button',text),{type:'button',className:'btn'});}
 function mount(slot,{owner,list,change,valid=()=>true}){
  if(!slot||mounted.has(slot))return;
  const state={busy:false};mounted.set(slot,state);
  const title=el('h2','Uporabniki'),status=el('p',''),rows=el('div',''),refresh=button('Osveži uporabnike');
  status.setAttribute('role','status');
  slot.replaceChildren(title,status,rows,refresh);
  const current=()=>slot.isConnected&&mounted.get(slot)===state&&valid();
  const disable=value=>{state.busy=value;for(const b of slot.querySelectorAll('button'))b.disabled=value;};
  async function paint(){
   const data=await list();
   if(!current())return;
   rows.replaceChildren();
   for(const user of data){
    const row=el('div','');row.style.cssText='display:flex;gap:10px;align-items:center;flex-wrap:wrap;padding:10px 0;border-bottom:1px solid #ddd';
    const self=user.user_id===owner;
    row.append(el('span',user.email+' – '+(self?'Administrator':user.approved?'Odobren':'Brez dostopa / čaka na odobritev')));
    if(!self){
     const control=button(user.approved?'Odvzemi dostop':'Odobri');
     control.disabled=state.busy;
     control.setAttribute('aria-label',control.textContent+' – '+user.email);
     control.onclick=async()=>{
      if(!current()||state.busy||!confirm(control.getAttribute('aria-label')+'?'))return;
      disable(true);
      try{
       await change(user.user_id,!user.approved);
       if(!current())return;
       // Never leave stale approval controls enabled if refresh fails.
       rows.replaceChildren();
       status.textContent='Sprememba dostopa je shranjena.';
       await paint();
      }catch(error){if(current()){rows.replaceChildren();status.textContent=error.message||'Dostopa ni mogoče spremeniti.';}}
      finally{if(current())disable(false);}
     };
     row.append(control);
    }
    rows.append(row);
   }
  }
  async function load(){
   if(!current()||state.busy)return;
   disable(true);rows.replaceChildren();status.textContent='Nalaganje uporabnikov …';
   try{await paint();if(current())status.textContent='';}
   catch(error){if(current())status.textContent=error.message||'Uporabnikov ni mogoče naložiti.';}
   finally{if(current())disable(false);}
  }
  refresh.onclick=load;void load();
 }
 return Object.freeze({mount});
})();
