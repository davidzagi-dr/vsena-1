(() => {
  const style = document.createElement('style');
  style.textContent = `
    #zg-work-order-backdrop{position:fixed;inset:0;z-index:10000;background:#0b1524aa;display:flex;align-items:flex-start;justify-content:center;padding:18px;overflow:auto}
    #zg-work-order{width:min(100%,1040px);background:#f3f5f8;border-radius:16px;padding:20px;box-shadow:0 20px 70px #0005}
    #zg-work-order h2,#zg-work-order h3{margin-top:0}
    #zg-work-order .wo-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
    #zg-work-order .wo-wide{grid-column:1/-1}
    #zg-work-order label.field{display:flex;flex-direction:column;gap:5px;font-weight:700;font-size:12px;color:#607083}
    #zg-work-order input,#zg-work-order textarea{width:100%;border:1px solid #d9e0e8;border-radius:8px;padding:10px;background:white;color:#1b2431}
    #zg-work-order textarea{min-height:84px;resize:vertical}
    #zg-work-order table{min-width:0;width:100%;border-collapse:collapse}
    #zg-work-order th,#zg-work-order td{padding:9px 10px;border-bottom:1px solid #e2e7ed;text-align:left;white-space:normal}
    #zg-work-order th{font-size:11px;background:#f8fafc}
    #zg-work-order .wo-attachments{display:grid;grid-template-columns:repeat(auto-fill,minmax(170px,1fr));gap:10px}
    #zg-work-order .wo-attachment{border:1px solid #d9e0e8;background:white;border-radius:10px;padding:9px;min-width:0}
    #zg-work-order .wo-attachment img{display:block;width:100%;height:115px;object-fit:cover;border-radius:7px;margin-bottom:7px}
    #zg-work-order .wo-footer{position:sticky;bottom:-20px;background:#f3f5f8;padding:12px 0 4px;display:flex;justify-content:flex-end;gap:8px;flex-wrap:wrap}
    @media(max-width:640px){#zg-work-order-backdrop{padding:8px}#zg-work-order{padding:14px}#zg-work-order .wo-grid{grid-template-columns:1fr}#zg-work-order .wo-wide{grid-column:auto}}
  `;
  document.head.append(style);

  const text = value => String(value ?? '').trim();
  const safe = value => window.esc ? window.esc(value) : String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const tidy = value => text(value) || '—';
  let attachmentUrls = [];
  let loadedFiles = [];
  let escapeHandler = null;

  function close() {
    if (escapeHandler) document.removeEventListener('keydown', escapeHandler);
    escapeHandler = null;
    document.getElementById('zg-work-order-backdrop')?.remove();
    attachmentUrls.forEach(url => URL.revokeObjectURL(url));
    attachmentUrls = [];
    loadedFiles = [];
  }

  function measurementRows(project) {
    return Object.entries(project.measurements || {}).flatMap(([template, value]) => {
      const rows = Array.isArray(value?.rows) ? value.rows : [];
      return rows.filter(r => [r.name,r.length,r.width,r.qty].some(x => text(x))).map(r => ({
        template,
        name: text(r.name) || template,
        length: text(r.length),
        width: text(r.width),
        qty: text(r.qty) || '1',
        area: r.length && r.width ? ((Number(String(r.length).replace(',','.')) * Number(String(r.width).replace(',','.')) * Number(String(r.qty || 1).replace(',','.'))) / 10000).toFixed(3) : ''
      }));
    });
  }

  function renderMeasures(project) {
    const rows = measurementRows(project);
    if (!rows.length) return '<p class="help">V projektu še ni vnesenih mer.</p>';
    return `<div style="overflow:auto"><table><thead><tr><th>Predloga / kamen</th><th>Element</th><th>Dolžina (cm)</th><th>Širina (cm)</th><th>Kosov</th><th>Skupaj (m²)</th></tr></thead><tbody>${rows.map(r => `<tr><td>${safe(r.template)}</td><td>${safe(r.name)}</td><td>${safe(r.length||'—')}</td><td>${safe(r.width||'—')}</td><td>${safe(r.qty)}</td><td>${safe(r.area||'—')}</td></tr>`).join('')}</tbody></table></div>`;
  }

  function field(name, label, value, type='text', wide=false) {
    return `<label class="field${wide?' wo-wide':''}">${safe(label)}<input name="${safe(name)}" type="${type}" value="${safe(value)}"></label>`;
  }
  function textarea(name,label,value) {
    return `<label class="field wo-wide">${safe(label)}<textarea name="${safe(name)}">${safe(value)}</textarea></label>`;
  }

  async function open(projectId) {
    const project = db.projects.find(x => x.id === projectId);
    if (!project) { toast('Projekta ni mogoče najti.'); return; }
    close();
    const work = project.workOrder || {};
    const client = db.clients.find(x => x.id === project.client) || {};
    const materials = Object.keys(project.measurements || {}).filter(x => !/prazen list|opis dela/i.test(x));
    let files = [];
    const mount = document.createElement('div');
    mount.id = 'zg-work-order-backdrop';
    mount.innerHTML = `<section id="zg-work-order" role="dialog" aria-modal="true" aria-labelledby="zg-work-order-title">
      <div class="sectiontop"><div><div class="eyebrow">KAMNOSEŠTVO ZAGORC</div><h2 id="zg-work-order-title">Delovni nalog za delavnico</h2><p class="help">Mere so prenesene iz projekta. Prodajne cene so skrite, razen če jih vključiš.</p></div><button type="button" class="btn" data-close>✕ Zapri</button></div>
      <form id="zg-work-order-form">
        <section class="panel"><h3>Podatki o projektu</h3><div class="wo-grid">
          ${field('clientName','Stranka',client.name||project.clientName)}
          ${field('location','Lokacija objekta',project.objectLocation||project.address)}
          ${field('projectType','Vrsta projekta',work.projectType||project.name)}
          ${field('deadline','Rok izdelave',work.deadline||project.deadline,'date')}
          ${field('stoneType','Vrsta kamna',work.stoneType||materials.join(', '))}
          ${field('thicknesses','Debeline materiala',work.thicknesses||'')}
        </div></section>
        <section class="panel spaced"><h3>Mere in kosi</h3><p class="help">Pregled se samodejno posodablja iz shranjenih mer projekta.</p>${renderMeasures(project)}</section>
        <section class="panel spaced"><div class="sectiontop"><div><h3>Fotografije in izrisi</h3><p class="help">Označi datoteke, ki jih želiš dodati v nalog.</p></div><button type="button" class="btn" data-project-photos>Odpri priloge projekta</button></div><div class="wo-attachments" data-attachments><p class="help">Nalagam priloge …</p></div></section>
        <section class="panel spaced"><h3>Navodila</h3><div class="wo-grid">
          ${textarea('fabrication','Navodila za izdelavo',work.fabrication||'')}
          ${textarea('installation','Navodila za montažo',work.installation||'')}
          ${textarea('notes','Dodatne opombe',work.notes||'')}
        </div><label style="display:flex;align-items:center;gap:8px;margin-top:14px;font-weight:700"><input type="checkbox" name="includePrices" ${work.includePrices?'checked':''} style="width:auto"> Vključi prodajne cene v delovni nalog</label></section>
        <div class="wo-footer"><button type="button" class="btn" data-close>Prekliči</button><button type="button" class="btn" data-save>Shrani nalog</button><button type="button" class="btn primary" data-print>Natisni / Shrani kot PDF</button></div>
      </form>
    </section>`;
    document.body.append(mount);
    const dialog = mount.querySelector('#zg-work-order');
    const form = dialog.querySelector('form');
    mount.addEventListener('click', e => { if (e.target === mount) close(); });
    dialog.querySelectorAll('[data-close]').forEach(button => button.addEventListener('click', close));
    dialog.querySelector('[data-project-photos]').addEventListener('click', async () => {
      await saveForm(project,form);
      close();
      selectedProjectId = projectId;
      window.zagorcProjectTab = 'photos';
      page = 'project-detail';
      render();
      scrollTo(0,0);
    });
    dialog.querySelector('[data-save]').addEventListener('click', async () => {
      await saveForm(project,form);
      toast('Delovni nalog shranjen.');
    });
    dialog.querySelector('[data-print]').addEventListener('click', async () => {
      const printWindow = window.open('', '_blank');
      if (!printWindow) { toast('Brskalnik je blokiral tiskalno okno. Dovoli pojavna okna.'); return; }
      const data = await saveForm(project,form);
      await print(project,data,files,printWindow);
    });
    escapeHandler = event => { if (event.key === 'Escape' && document.getElementById('zg-work-order-backdrop')) close(); };
    document.addEventListener('keydown', escapeHandler);
    try {
      files = await attachmentList(projectId);
      loadedFiles = files;
      if (!mount.isConnected) return;
      const selected = new Set(work.attachments || []);
      const box = dialog.querySelector('[data-attachments]');
      if (!files.length) { box.innerHTML='<p class="help">Projekt še nima fotografij ali izrisov.</p>'; return; }
      box.innerHTML = files.map(file => {
        const image = (file.type||'').startsWith('image/');
        const url = image ? URL.createObjectURL(file.blob) : '';
        if(url) attachmentUrls.push(url);
        return `<label class="wo-attachment"><input type="checkbox" name="attachments" value="${safe(file.id)}" ${selected.has(file.id)?'checked':''} style="width:auto"><div style="margin-top:6px">${image?`<img src="${url}" alt="${safe(file.name)}">`:'<div style="height:115px;display:grid;place-items:center;background:#f4f6f8;border-radius:7px;margin-bottom:7px">📄</div>'}</div><span style="font-size:12px;overflow-wrap:anywhere">${safe(file.name)}</span></label>`;
      }).join('');
    } catch (error) {
      const box=dialog.querySelector('[data-attachments]');
      if(box) box.innerHTML='<p class="help">Prilog ni bilo mogoče naložiti. Preveri internetno povezavo in poskusi znova.</p>';
    }
  }

  async function saveForm(project, form) {
    const values = new FormData(form);
    project.workOrder = {
      ...(project.workOrder||{}),
      clientName: text(values.get('clientName')),
      location: text(values.get('location')),
      projectType: text(values.get('projectType')),
      deadline: text(values.get('deadline')),
      stoneType: text(values.get('stoneType')),
      thicknesses: text(values.get('thicknesses')),
      fabrication: text(values.get('fabrication')),
      installation: text(values.get('installation')),
      notes: text(values.get('notes')),
      includePrices: values.get('includePrices') === 'on',
      attachments: values.getAll('attachments').map(String),
      updatedAt: new Date().toISOString()
    };
    save();
    return project.workOrder;
  }

  function readAsDataURL(blob) {
    return new Promise((resolve,reject) => {
      const reader = new FileReader();
      reader.onload=()=>resolve(reader.result);
      reader.onerror=()=>reject(reader.error||new Error('Datoteke ni mogoče prebrati.'));
      reader.readAsDataURL(blob);
    });
  }

  async function print(project,work,files,win) {
    try {
      const client = db.clients.find(x => x.id === project.client) || {};
      const rows = measurementRows(project);
      const chosen = files.filter(f => (work.attachments||[]).includes(f.id));
      const appendix = [];
      for (const file of chosen) {
        const type = file.type || file.blob?.type || '';
        if (type.startsWith('image/')) {
          const src = await readAsDataURL(file.blob);
          appendix.push(`<figure><img src="${src}" alt="${safe(file.name)}"><figcaption>${safe(file.name)}</figcaption></figure>`);
        } else if (type === 'application/pdf' || /\.pdf$/i.test(file.name||'')) {
          const src = await readAsDataURL(file.blob);
          appendix.push(`<section class="drawing"><h2>Izris: ${safe(file.name)}</h2><object data="${src}" type="application/pdf" aria-label="${safe(file.name)}"><a href="${src}">${safe(file.name)}</a></object></section>`);
        } else {
          appendix.push(`<p>Izbrana priloga: ${safe(file.name)}</p>`);
        }
      }
      const price = work.includePrices && typeof window.projectPriceLabel === 'function'
        ? `<section class="price"><b>Prodajna cena brez DDV:</b> ${safe(projectPriceLabel(project,false))} &nbsp; <b>z DDV:</b> ${safe(projectPriceLabel(project,true))}</section>` : '';
      const html = `<!doctype html><html lang="sl"><head><meta charset="utf-8"><title>Delovni nalog – ${safe(project.name)}</title><style>
        @page{size:A4;margin:13mm}*{box-sizing:border-box}body{font:12px Arial,sans-serif;color:#1b2431;margin:0}header{border-bottom:3px solid #1c293b;padding:0 0 12px;margin-bottom:14px;display:flex;justify-content:space-between;align-items:flex-start;gap:15px}header h1{font-size:22px;margin:0 0 5px}header p{margin:0;color:#627187}.badge{background:#edf3df;border-radius:20px;padding:7px 10px;font-weight:bold}.meta{display:grid;grid-template-columns:1fr 1fr;gap:7px 18px;margin:12px 0 16px}.meta div{border-bottom:1px solid #d7dde3;padding:6px 0}.meta .wide{grid-column:1/-1}.meta small{display:block;color:#64748b;font-size:10px;text-transform:uppercase;letter-spacing:.5px;margin-bottom:3px}h2{font-size:15px;margin:16px 0 8px}table{width:100%;border-collapse:collapse;margin:8px 0 14px}th,td{border:1px solid #cbd3d9;padding:6px 7px;text-align:left;vertical-align:top}th{background:#edf1f4;font-size:10px}.instructions{border:1px solid #d7dde3;border-radius:7px;padding:9px;min-height:18mm;white-space:pre-wrap;margin:7px 0}.photos{display:grid;grid-template-columns:1fr 1fr;gap:10px}.photos figure{margin:0;break-inside:avoid}.photos img{width:100%;max-height:85mm;object-fit:contain;border:1px solid #d7dde3}.photos figcaption{font-size:10px;margin-top:3px}.drawing{break-before:page;page-break-before:always}.drawing object{width:100%;height:260mm}.price{border:1px solid #d7dde3;padding:9px;margin:10px 0}.sign{display:grid;grid-template-columns:1fr 1fr;gap:35mm;margin-top:18mm}.sign div{border-top:1px solid #657080;padding-top:5px;color:#4b5563;font-size:10px}.pagebreak{break-before:page;page-break-before:always}@media print{.drawing{break-before:page}.photos{break-inside:avoid}}
      </style></head><body><header><div><h1>DELOVNI NALOG ZA DELAVNICO</h1><p>Kamnoseštvo Zagorc · ZAGI TEAM d.o.o.</p></div><span class="badge">ROK: ${safe(work.deadline?new Date(work.deadline+'T12:00:00').toLocaleDateString('sl-SI'):'—')}</span></header>
      <section class="meta"><div><small>Stranka</small><b>${safe(work.clientName||client.name||'—')}</b></div><div><small>Lokacija objekta</small><b>${safe(work.location||project.objectLocation||'—')}</b></div><div><small>Vrsta projekta</small><b>${safe(work.projectType||project.name||'—')}</b></div><div><small>Vrsta kamna</small><b>${safe(work.stoneType||'—')}</b></div><div class="wide"><small>Debeline materiala</small><b>${safe(work.thicknesses||'—')}</b></div></section>
      <h2>Mere posameznih kosov</h2>${rows.length?`<table><thead><tr><th>Material / predloga</th><th>Element</th><th>Dolžina (cm)</th><th>Širina (cm)</th><th>Kosov</th><th>Skupaj (m²)</th></tr></thead><tbody>${rows.map(r=>`<tr><td>${safe(r.template)}</td><td>${safe(r.name)}</td><td>${safe(r.length||'—')}</td><td>${safe(r.width||'—')}</td><td>${safe(r.qty)}</td><td>${safe(r.area||'—')}</td></tr>`).join('')}</tbody></table>`:'<p>V projektu še ni vnesenih mer.</p>'}
      <h2>Navodila za izdelavo</h2><div class="instructions">${safe(work.fabrication)||'—'}</div><h2>Navodila za montažo</h2><div class="instructions">${safe(work.installation)||'—'}</div><h2>Dodatne opombe</h2><div class="instructions">${safe(work.notes)||'—'}</div>${price}
      ${appendix.length?`<h2>Izbrane fotografije in izrisi</h2><div class="photos">${appendix.filter(x=>x.startsWith('<figure')).join('')}</div>${appendix.filter(x=>!x.startsWith('<figure')).join('')}`:''}<div class="sign"><div>Izdelal / pregledal</div><div>Datum in podpis</div></div><script>window.onload=()=>setTimeout(()=>window.print(),500)<\/script></body></html>`;
      win.document.open();win.document.write(html);win.document.close();
    } catch (error) {
      win.close();
      toast('Delovnega naloga ni bilo mogoče pripraviti za tisk.');
      console.error(error);
    }
  }

  window.kamenDelovniNalog = { open, close };
})();
