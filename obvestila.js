// Per-device delivery, account-wide reminder preferences.
window.kamenPush = (() => {
  const names={project:"Prihajajoči projekti",deadline:"Roki izdelave",task:"Koledarska opravila",important:"Pomembna opravila",invoice:"Zapadli neplačani računi",backup:"Neuspešna varnostna kopija"};
  let registration;
  function worker(){
    return registration ||= navigator.serviceWorker.register("./obvestila-sw.js")
      .catch(error=>{registration=null;throw error;});
  }
  async function subscription(){return (await worker()).pushManager.getSubscription();}
  async function mount(panel,call,owner,{desktop=false}={}){
    if(!panel || panel.dataset.owner===owner) return;
    panel.dataset.owner=owner;
    const message=document.createElement("p"); message.setAttribute("role","status");
    panel.replaceChildren(Object.assign(document.createElement("h2"),{textContent:"Obvestila"}),message);
    const supported=!desktop&&"serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
    try {
      const stillActive=()=>panel.isConnected&&panel.dataset.owner===owner;
      // Device registration can fail independently of account preferences
      // (for example a blocked service worker or an in-app browser).
      let sub=null, deviceError=false;
      if(supported) try { sub=await subscription(); } catch { deviceError=true; }
      if(!stillActive())return;
      const config=await call({action:"settings",endpoint:sub?.endpoint});
      if(!stillActive())return;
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
          if(!stillActive())return;
          await call({action:"preferences",rules});
          if(stillActive())message.textContent="Nastavitve obvestil so shranjene.";
        }catch(e){message.textContent=e.message;}finally{save.disabled=false;}
      };
      if(desktop){
        const note=Object.assign(document.createElement("p"),{textContent:"Namizna obvestila delujejo, ko je aplikacija odprta in odklenjena. Ta izbira velja za ta račun na tem računalniku."});
        const toggle=Object.assign(document.createElement("button"),{type:"button",className:"btn primary"});
        const test=Object.assign(document.createElement("button"),{type:"button",className:"btn",textContent:"Prikaži testno obvestilo"});
        let active=config.active===true;
        let exitBox;
        if(typeof config.afterExit==='boolean'){
          const label=document.createElement('label');
          exitBox=document.createElement('input');exitBox.type='checkbox';exitBox.checked=config.afterExit;
          label.append(exitBox,' Opomniki tudi po zaprtju programa');
          note.textContent='Windows lahko ob izhodu prevzame do 64 terminov za naslednjih 30 dni. Uporabi zadnje znane podatke. Spremembe na drugih napravah in napake varnostnih kopij preveri po ponovnem odprtju.';
          panel.insertBefore(label,form);
          exitBox.onchange=async()=>{
            exitBox.disabled=true;toggle.disabled=true;
            try{await call({action:'after-exit',value:exitBox.checked});message.textContent='Izbira je shranjena.';}
            catch(error){exitBox.checked=!exitBox.checked;message.textContent=error.message;}
            finally{exitBox.disabled=!active;toggle.disabled=false;}
          };
        }
        const update=()=>{if(exitBox){exitBox.disabled=!active;if(!active)exitBox.checked=false;}toggle.textContent=active?"Izključi namizna obvestila":"Vključi namizna obvestila";test.hidden=!active;};
        toggle.onclick=async()=>{
          if(!stillActive())return;
          toggle.disabled=true;
          try{active=(await call({action:"desktop-toggle"})).active;update();}
          catch(error){message.textContent=error.message;}finally{toggle.disabled=false;}
        };
        test.onclick=async()=>{
          if(!stillActive())return;
          test.disabled=true;
          try{await call({action:"test"});message.textContent="Preveri obvestila na tem računalniku.";}
          catch(error){message.textContent=error.message;}finally{test.disabled=false;}
        };
        update();panel.insertBefore(note,form);panel.insertBefore(toggle,form);panel.insertBefore(test,form);return;
      }
      if(!supported){message.textContent="Na iPhonu dodaj aplikacijo na domači zaslon in jo odpri z ikono. Na računalniku uporabi brskalnik s podporo za potisna obvestila.";return;}
      if(deviceError){message.textContent="Potisna obvestila na tej napravi niso dosegljiva. Osebne nastavitve lahko vseeno shraniš.";return;}
      if(config.occupied){message.textContent="Ta naprava je naročena na obvestila drugega uporabnika. Pred zamenjavo jih izključi v prejšnjem računu.";return;}
      let active=!!(config.active && sub);
      const toggle=document.createElement("button");toggle.type="button";toggle.className="btn primary";
      const test=Object.assign(document.createElement("button"),{type:"button",className:"btn",textContent:"Pošlji testno obvestilo"});
      test.onclick=async()=>{
        test.disabled=true;
        try{
          if(!stillActive()||!active||!sub)return;
          await call({action:"test",endpoint:sub.endpoint});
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
          if(!stillActive())return;
          if(active){
            await call({action:"disable",endpoint:sub.endpoint});
            active=false;
            await sub.unsubscribe();sub=null;
          }else{
            if(await Notification.requestPermission()!=="granted")throw Error("Dovoli obvestila za kamenZAGI v nastavitvah naprave.");
            if(!stillActive())return;
            if(sub){await sub.unsubscribe();sub=null;}
            const b64=config.publicKey.replace(/-/g,"+").replace(/_/g,"/");
            const key=Uint8Array.from(atob(b64),c=>c.charCodeAt(0));
            sub=await (await worker()).pushManager.subscribe({userVisibleOnly:true,applicationServerKey:key});
            if(!stillActive())return;
            await call({action:"subscribe",subscription:sub.toJSON()});active=true;
          }
          message.textContent=active?"Ta naprava je naročena na obvestila.":"Obvestila na tej napravi so izključena.";
        }catch(e){message.textContent=e.message||"Nastavitev naprave ni uspela.";}finally{label();toggle.disabled=false;}
      };
    }catch(error){
      if(panel.dataset.owner!==owner)return;
      message.textContent=error.message||"Nastavitev obvestil ni mogoče prebrati.";
      delete panel.dataset.owner;
    }
  }
  function openTarget(owner){
    const u=new URL(location.href),kind=u.searchParams.get("obvestilo");
    if(!kind)return;
    const id=u.searchParams.get("zapis"),same=owner===u.searchParams.get("uporabnik");
    for(const k of ["obvestilo","zapis","uporabnik"])u.searchParams.delete(k);
    history.replaceState(null,"",u);
    if(!same){toast("To obvestilo pripada drugemu uporabniku.");return;}
    openRecord(kind,id);
  }
  function openRecord(kind,id){
    if(["project","deadline"].includes(kind)&&db.projects.some(x=>x.id===id))openProject(id);
    else if(kind==="invoice"&&db.invoices.some(x=>x.id===id))openForm("invoices",id);
    else if(["task","important"].includes(kind)&&db.calendarTasks.some(x=>x.id===id)){go("calendar");editCalendarTask(id);}
    else if(kind==="backup"||kind==="test")go("settings");
    else toast("Zapis ni več na voljo.");
  }
  return {mount,openTarget,openRecord};
})();