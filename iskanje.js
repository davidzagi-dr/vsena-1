// The index contains shared business records from the signed-in app.
function kamenSearchRows(data, files, rawQuery) {
  const clean = value => String(value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^\p{L}\p{N}]+/gu,"");
  const needle=clean(rawQuery), terms=String(rawQuery).trim().split(/\s+/).map(clean).filter(Boolean), found=[];
  if(!needle) return found;
  const clients=new Map((data.clients||[]).map(c=>[c.id,c]));
  function add(section,id,title,detail,fields) {
    const values=fields.map(clean); if(values.some(v=>v.includes(needle))||terms.every(t=>values.some(v=>v.includes(t)))) found.push({section,id,title,detail});
  }
  for(const c of clients.values()){
    add("Stranke",c.id,c.name,c.address,[c.name,c.address,c.email,c.phone,c.tax]);
  }
  const projects=new Map();
  for(const p of data.projects||[]){
    projects.set(p.id,p);
    const c=clients.get(p.client)||{};
    add(p.status==="Zaključeno"?"Zaključeni projekti":"Aktivni projekti",p.id,p.name,p.objectLocation,
      [p.name,p.notes,p.description,p.number,p.id,p.objectLocation,p.address,p.status,c.name,c.address,c.phone,c.email]);
  }
  for(const [type,section] of [["offers","Ponudbe"],["invoices","Računi"]]){
    for(const d of data[type]||[]){
      const c=clients.get(d.client)||{}, name=d.offerClientName||c.name||"";
      add(section,d.id,d.number||"Osnutek",name,[d.number,d.desc,d.offerClientAddress,d.offerClientPhone,d.offerClientEmail,
        name,c.address,c.phone,c.email,d.status,d.date,d.due,...(d.items||[]).map(row=>row.desc)]);
    }
  }
  for(const file of files){
    const p=projects.get(file.projectId);
    if(p) add("Projektne priponke",p.id,file.name,p.name,[file.name,p.name]);
  }
  return found;
}
(() => {
  const box=document.getElementById("kamen-search"),input=box.querySelector("input"),results=box.querySelector("[role=region]");
  let files=[],loadedAt=0,pending=null,generation=0,error=false,searchTimer=0,fileTimer=0;
  const cancelTimers=()=>{clearTimeout(searchTimer);clearTimeout(fileTimer);};
  async function loadFiles() {
    if(pending||Date.now()-loadedAt<120000)return;
    const token=generation;
    pending=(async()=>{
      const next=[];
      let incomplete=false;
      const projects=[...(db.projects||[])];
      let cursor=0;
      async function worker(){while(cursor<projects.length){
        const p=projects[cursor++];
        if(token!==generation)return;
        const names=new Set();
        try { for(const f of await (window.zagPreviewPhotoList ? window.zagPreviewPhotoList(p.id) : localAttachmentList(p.id))) names.add(f.name); } catch { incomplete=true; }
        const storage=attachmentStorage();
        if(storage&&navigator.onLine){
          try{
            for(let offset=0;;offset+=100){
              const {data,error}=await storage.list(p.id,{limit:100,offset,sortBy:{column:"name",order:"asc"}});
              if(error)throw error;
              for(const entry of data){
                const m=entry.name.match(/^[^_]+_\d+_(.*)$/);
                if(!m||!entry.id)continue;
                let name=m[1];
                try{name=/^(?:[\da-f]{2})+$/i.test(name)?new TextDecoder().decode(Uint8Array.from(name.match(/../g),v=>parseInt(v,16))):decodeURIComponent(name.replace(/~/g,"%"));}catch{}
                names.add(name);
              }
              if(data.length<100)break;
            }
          }catch{incomplete=true;}
        }
        for(const name of names)next.push({projectId:p.id,name});
      }}
      await Promise.all(Array.from({length:Math.min(4,projects.length)},()=>worker()));
      if(token!==generation)return;
      files=next;error=incomplete;loadedAt=Date.now();
    })().finally(()=>{if(token===generation){pending=null;if(input.value)renderResults();}});
  }
  function close(){cancelTimers();input.value="";results.hidden=true;results.replaceChildren();}
  function renderResults(){
    if(!document.documentElement.classList.contains("zag-auth-ok") && !(typeof window.zagPreviewFlush==="function" && !document.querySelector("dialog[open]"))){close();return;}
    const query=input.value.trim();results.replaceChildren();results.hidden=!query;
    if(!query)return;
    const rows=kamenSearchRows(db,files,query),groups=new Map();
    for(const r of rows){if(!groups.has(r.section))groups.set(r.section,[]);groups.get(r.section).push(r);}
    for(const [name,items] of groups){
      const heading=document.createElement("h3");heading.textContent=name+" ("+items.length+")";results.append(heading);
      for(const r of items.slice(0,20)){
        const b=document.createElement("button");b.type="button";b.className="btn";b.textContent=[r.title,r.detail].filter(Boolean).join(" · ");
        b.onclick=()=>{close();
          if(name==="Stranke")openClient(r.id);
          else if(name==="Računi"||name==="Ponudbe")openForm(name==="Računi"?"invoices":"offers",r.id);
          else{openProject(r.id);if(name==="Projektne priponke")setProjectTab("photos");}
        };results.append(b);
      }
      if(items.length>20){const note=document.createElement("p");note.textContent="Prikazanih 20 od "+items.length+" — zoži iskanje.";results.append(note);}
    }
    if(!rows.length)results.append(pending?"Iskanje priponk …":"Ni zadetkov.");
    else if(pending)results.append(" Iskanje priponk …");
    if(error)results.append(" Seznam priponk je delno dostopen.");
  }
  input.addEventListener("input",()=>{cancelTimers();if(!input.value.trim()){close();return;}searchTimer=setTimeout(renderResults,120);fileTimer=setTimeout(()=>{if(input.value.trim()){void loadFiles();renderResults();}},450);});
  box.addEventListener("keydown",e=>{if(e.key==="Escape"){close();input.focus();}else if(e.key==="ArrowDown"||e.key==="ArrowUp"){const buttons=[...results.querySelectorAll("button")];if(!buttons.length)return;e.preventDefault();const i=buttons.indexOf(document.activeElement);const next=e.key==="ArrowDown"?i+1:i<0?buttons.length-1:i-1;if(next<0)input.focus();else buttons[Math.min(next,buttons.length-1)]?.focus();}else if(e.key==="Enter"&&e.target===input){clearTimeout(searchTimer);renderResults();const first=results.querySelector("button");if(first){e.preventDefault();first.click();}}});
  document.addEventListener("pointerdown",e=>{if(!box.contains(e.target))close();});
  window.clearKamenSearch=()=>{generation++;pending=null;loadedAt=0;files=[];error=false;close();};
})();