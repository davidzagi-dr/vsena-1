// Per-device delivery, account-wide reminder preferences.
window.kamenPush = (() => {
  const names={project:"Prihajajoči projekti",deadline:"Roki izdelave",task:"Koledarska opravila",important:"Pomembna opravila",invoice:"Zapadli neplačani računi",backup:"Neuspešna varnostna kopija"};
  let registration;
  function worker(){
    return registration ||= navigator.serviceWorker.register("./obvestila-sw.js").then(()=>navigator.serviceWorker.ready)
      .catch(error=>{registration=null;throw error;});
  }
  async function subscription(){return (await worker()).pushManager.getSubscription();}
  async function mount(panel,call,owner){
    if(!panel || panel.dataset.owner===owner) return;
    panel.dataset.owner=owner;
    const message=document.createElement("p"); message.setAttribute("role","status");
    panel.replaceChildren(Object.assign(document.createElement("h2"),{textContent:"Obvestila"}),message);
    const supported="serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
    try {
      let sub=supported ? await subscription() : null;
      const config=await call({action:"settings",endpoint:sub?.endpoint});
      if(!panel.isConnected||panel.dataset.owner!==owner)return;
      const form=document.createElement("form");
      const rows={};
      for(const [kind,label] of Object.entries(names)){
        const rule=config.rules[kind];
        const row=document.createElement("fieldset");
        const legend=document.createElement("legend");legend.textContent=label;row.append(legend);
        function input(caption,type,value){
          const l=document.createElement("label"), i=document.createElement("input");
          i.type=type;if(type==="checkbox")i.checked=value;else i.value=value;
          l.append(i," "+caption+" ");row.append(l);return i;
        }
        const enabled=input("Vključeno","checkbox",rule.enabled);
        const days=kind==="backup"?null:input(kind==="invoice"?"dni po zapadlosti (0 = prvi dan zamude)":"dni pred dogodkom","number",rule.days);
        if(days){days.min=0;days.max=60;days.required=true;}
        const time=input("ura obvestila","time",rule.time);time.required=true;
        rows[kind]={enabled,days,time};form.append(row);
      }
      const save=Object.assign(document.createElement("button"),{type:"submit",className:"btn",textContent:"Shrani nastavitve obvestil"});
      form.append(save);panel.append(form);
      form.onsubmit=async e=>{
        e.preventDefault();save.disabled=true;
        try{
          const rules=Object.fromEntries(Object.entries(rows).map(([k,r])=>[k,{enabled:r.enabled.checked,days:Number(r.days?.value||0),time:r.time.value}]));
          await call({action:"preferences",rules});message.textContent="Nastavitve obvestil so shranjene.";
        }catch(e){message.textContent=e.message;}finally{save.disabled=false;}
      };
      if(!supported){message.textContent="Na iPhonu dodaj aplikacijo na domači zaslon in jo odpri z ikono. Na računalniku uporabi brskalnik s podporo za potisna obvestila.";return;}
      let active=config.active;
      const toggle=document.createElement("button");toggle.type="button";toggle.className="btn primary";
      const test=Object.assign(document.createElement("button"),{type:"button",className:"btn",textContent:"Pošlji testno obvestilo"});
      test.onclick=async()=>{
        test.disabled=true;
        try{
          await call({action:"test",endpoint:sub?.endpoint});
          message.textContent="Zahteva za testno obvestilo je sprejeta. Preveri obvestila na tej napravi.";
        }catch(e){message.textContent=e.message||"Pošiljanje testnega obvestila ni uspelo.";}
        finally{test.disabled=false;}
      };
      panel.insertBefore(test,form);
      const label=()=>{
        toggle.textContent=active?"Izključi obvestila na tej napravi":"Vključi obvestila na tej napravi";
        test.hidden=!active;
      };
      label();panel.insertBefore(toggle,form);
      toggle.onclick=async()=>{
        toggle.disabled=true;
        try {
          if(active){await call({action:"disable",endpoint:sub.endpoint});await sub.unsubscribe();sub=null;active=false;}
          else{
            if(await Notification.requestPermission()!=="granted")throw Error("Dovoli obvestila za kamenZAGI v nastavitvah naprave.");
            if(sub){await sub.unsubscribe();sub=null;}
            const b64=config.publicKey.replace(/-/g,"+").replace(/_/g,"/");
            const key=Uint8Array.from(atob(b64),c=>c.charCodeAt(0));
            sub=await (await worker()).pushManager.subscribe({userVisibleOnly:true,applicationServerKey:key});
            await call({action:"subscribe",subscription:sub.toJSON()});active=true;
          }
          message.textContent=active?"Ta naprava je naročena na obvestila.":"Obvestila na tej napravi so izključena.";
        }catch(e){message.textContent=e.message||"Nastavitev naprave ni uspela.";}finally{label();toggle.disabled=false;}
      };
    }catch(error){message.textContent=error.message||"Nastavitev obvestil ni mogoče prebrati."; delete panel.dataset.owner;}
  }
  function openTarget(owner){
    const u=new URL(location.href),kind=u.searchParams.get("obvestilo");
    if(!kind)return;
    const id=u.searchParams.get("zapis"),same=owner===u.searchParams.get("uporabnik");
    for(const k of ["obvestilo","zapis","uporabnik"])u.searchParams.delete(k);
    history.replaceState(null,"",u);
    if(!same){toast("To obvestilo pripada drugemu uporabniku.");return;}
    if(["project","deadline"].includes(kind)&&db.projects.some(x=>x.id===id))openProject(id);
    else if(kind==="invoice"&&db.invoices.some(x=>x.id===id))openForm("invoices",id);
    else if(["task","important"].includes(kind)&&db.calendarTasks.some(x=>x.id===id)){go("calendar");editCalendarTask(id);}
    else if(kind==="backup"||kind==="test")go("settings");
    else toast("Zapis ni več na voljo.");
  }
  return {mount,openTarget};
})();