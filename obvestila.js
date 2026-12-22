// Per-device delivery, account-wide reminder preferences.
window.kamenPush = (() => {
  const names={project:"Prihajajoči projekti",deadline:"Roki izdelave",task:"Koledarska opravila",important:"Pomembna opravila",invoice:"Zapadli neplačani računi",backup:"Neuspešna varnostna kopija"};
  let registration;
  function worker(){
    return registration ||= navigator.serviceWorker.register("./obvestila-sw.js").then(()=>navigator.serviceWorker.ready)
      .catch(error=>{registration=null;throw error;});
  }

  async function mount(panel,call,owner){
    if(!panel || panel.dataset.owner===owner) return;
    panel.dataset.owner=owner;
    const message=document.createElement("p"); message.setAttribute("role","status");
    panel.replaceChildren(Object.assign(document.createElement("h2"),{textContent:"Obvestila"}),message);
    const apple=/iPhone|iPad|iPod/.test(navigator.userAgent)||(navigator.platform==="MacIntel"&&navigator.maxTouchPoints>1);
    const install=apple&&!navigator.standalone&&!matchMedia("(display-mode: standalone)").matches;
    const state=document.createElement("p");state.style.cssText="font-weight:600;line-height:1.5";
    panel.insertBefore(state,message);
    state.textContent=install?"Za obvestila odpri kamenZAGI v Safariju, izberi Deli → Dodaj na začetni zaslon in aplikacijo zaženi z ikono. Nato odpri Več → Obvestila.":"Preverjam obvestila na tej napravi …";
    const supported=!install&&"serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
    try {
      if(!navigator.onLine)throw Error("Za nastavitev obvestil se poveži z internetom.");
      const reg=supported?await Promise.race([worker(),new Promise((_,reject)=>setTimeout(()=>reject(Error("Priprava obvestil traja predolgo.")),12000))]):null;
      let sub=reg?await reg.pushManager.getSubscription():null;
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
      if(install)return;
      if(!supported){state.textContent="Na iPhonu dodaj aplikacijo na domači zaslon in jo odpri z ikono. Na računalniku uporabi brskalnik s podporo za potisna obvestila.";return;}
      let active=!!(config.active&&sub),uncertain=false;
      const display=()=>{
        state.textContent=uncertain?"Naročnina ni potrjena. Ponovno odpri Obvestila.":Notification.permission==="denied"?"Dovoljenje je zavrnjeno. V nastavitvah naprave omogoči obvestila za kamenZAGI in znova odpri aplikacijo.":active&&Notification.permission==="granted"?"Obvestila so vključena tudi pri zaprti aplikaciji.":"Obvestila na tej napravi so izključena.";
      };
      display();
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
        test.hidden=!active||Notification.permission!=="granted";
        test.disabled=test.hidden;test.style.display=test.hidden?"none":"";
        toggle.disabled=!active&&Notification.permission==="denied";
        display();
      };
      label();panel.insertBefore(toggle,form);
      toggle.onclick=async()=>{
        toggle.disabled=true;test.disabled=true;message.textContent="";
        try {
          if(active){await call({action:"disable",endpoint:sub.endpoint});active=false;await sub.unsubscribe();sub=null;}
          else{
            if(Notification.permission!=="granted"&&await Notification.requestPermission()!=="granted")throw Error("Dovoli obvestila za kamenZAGI v nastavitvah naprave.");
            if(sub){await sub.unsubscribe();sub=null;}
            const b64=config.publicKey.replace(/-/g,"+").replace(/_/g,"/");
            const key=Uint8Array.from(atob(b64),c=>c.charCodeAt(0));
            sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:key});
            uncertain=true;await call({action:"subscribe",subscription:sub.toJSON()});
            const check=await call({action:"settings",endpoint:sub.endpoint});
            if(!check.active)throw Error("Strežnik ni potrdil naročnine. Poskusi znova.");
            uncertain=false;active=true;
          }
          message.textContent=active?"Ta naprava je naročena na obvestila.":"Obvestila na tej napravi so izključena.";
        }catch(e){message.textContent=e.message||"Nastavitev naprave ni uspela.";}finally{label();}
      };
    }catch(error){
      if(!panel.isConnected||panel.dataset.owner!==owner)return;
      if(!install)state.textContent="Stanja obvestil ni mogoče preveriti.";
      message.textContent=error.message||"Nastavitev obvestil ni mogoče prebrati.";
      const retry=Object.assign(document.createElement("button"),{type:"button",className:"btn",textContent:"Poskusi znova"});
      retry.onclick=()=>{delete panel.dataset.owner;void mount(panel,call,owner);};
      panel.append(retry);
    }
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
    else if(kind==="test")openPanel();
    else if(kind==="backup")go("settings");
    else toast("Zapis ni več na voljo.");
  }
  function openPanel(){
    go("settings");
    requestAnimationFrame(()=>{
      const panel=document.getElementById("kamen-push-panel");
      if(!panel)return;
      if(!panel.childElementCount)panel.textContent="Za nastavitev obvestil se prijavi s povezavo v internet.";
      panel.style.scrollMarginTop="80px";panel.scrollIntoView({block:"start"});
    });
  }
  return {mount,openTarget,openPanel};
})();