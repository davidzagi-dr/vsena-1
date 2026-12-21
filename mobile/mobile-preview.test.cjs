const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const {createServer}=require('node:http');
const {once}=require('node:events');
const path=require('node:path');
const {test}=require('node:test');
const {build}=require('./build-preview.cjs');
const {chromium,webkit,devices}=require('playwright');
const {execFile}=require('node:child_process');
const {promisify}=require('node:util');
const {PNG}=require('pngjs');
const exec=promisify(execFile);
const jsQR=require('jsqr');
const {jsPDF}=require('../windows/node_modules/jspdf');

const www=path.join(__dirname,'www');
const img=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a0ioAAAAASUVORK5CYII=','base64');
const documentFixture=new jsPDF();
documentFixture.text('Priloga mobilnega preizkusa',12,12);
const pdf=Buffer.from(documentFixture.output('arraybuffer'));
const headers={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8',
 '.css':'text/css','.svg':'image/svg+xml','.jpg':'image/jpeg','.webmanifest':'application/manifest+json'};
async function listen(){
 const server=createServer(async(req,res)=>{
  try{
   const url=new URL(req.url,'http://127.0.0.1');
   const relative=url.pathname==='/'?'index.html':decodeURIComponent(url.pathname.slice(1));
   const file=path.resolve(www,relative);
   if(!file.startsWith(www+path.sep))throw Error('Invalid fixture path');
   const content=await fs.readFile(file);
   res.writeHead(200,{'content-type':headers[path.extname(file)]||'application/octet-stream','cache-control':'no-store'}).end(content);
  }catch{res.writeHead(404).end();}
 });
 server.listen(0,'127.0.0.1');
 await once(server,'listening');
 return {server,origin:'http://127.0.0.1:'+server.address().port};
}
test('emulated mobile screen stays usable and saves through the real encrypted browser store after offline reload',async t=>{
 await build();
 await t.test('mobilni opomniki',require('./mobile-agenda.test.cjs'));
 await t.test('sistemski opomniki',require('./mobile-reminders.test.cjs'));
 for(const [name,type,options] of [
  ['Pixel 7',chromium,process.env.KAMENZAGI_CHROMIUM_PATH?{executablePath:process.env.KAMENZAGI_CHROMIUM_PATH}:{}],
  ['iPhone 13',process.env.KAMENZAGI_WEBKIT==='1'?webkit:chromium,process.env.KAMENZAGI_WEBKIT==='1'?{}:process.env.KAMENZAGI_CHROMIUM_PATH?{executablePath:process.env.KAMENZAGI_CHROMIUM_PATH}:{}],
 ])await t.test(name,async t=>{
  const {server,origin}=await listen();
  const disconnect=()=>new Promise(resolve=>{
   if(!server.listening)return resolve();
   server.close(resolve);
   server.closeAllConnections();
  });
  t.after(disconnect);
  const browser=await type.launch(options);
  try{
   const context=await browser.newContext(devices[name]);
   const open=async()=>{
    const page=await context.newPage();
    page.setDefaultTimeout(15000);
    await page.goto(origin+'/');
    return page;
   };
   const external=[];
   await context.route(url=>/^https?:$/.test(url.protocol)&&url.origin!==origin,route=>{
    external.push(route.request().url());return route.abort();
   });
   let page=await context.newPage();
   page.setDefaultTimeout(15000);
   // Freeze page time before navigation so slow CI startup cannot consume the intro.
   await page.clock.install();
   await page.clock.pauseAt(new Date(Date.now()+1000));
   await page.goto(origin+'/');
   const intro=page.locator('#kamen-intro');
   await intro.locator('img').evaluate(img=>img.decode());
   await intro.getByRole('button',{name:'Preskoči'}).click();
   assert.equal(await intro.count(),0);
   await page.clock.resume();
   await page.waitForFunction(()=>document.documentElement.dataset.mobileOffline==='ready'||document.documentElement.dataset.mobileOffline==='unsupported');
   assert.equal(await page.locator('html').getAttribute('data-mobile-offline'),'ready','WebCrypto, IndexedDB, Web Locks and SW are required');
   await page.waitForFunction(()=>!!navigator.serviceWorker.controller);
   const unlock=async()=>{
    const gate=page.locator('dialog[open]:has(input[type=password])');
    assert.equal(await page.locator('#mobile-agenda').count(),0);
    await gate.locator('input[type=password]').fill('synthetic-mobile-vault');
    await gate.getByRole('button',{name:'Odkleni',exact:true}).click();
    await gate.waitFor({state:'hidden'});
   };
   // Take the fixture server down. WebKit's DevTools offline emulation can
   // fail a reload before the SW, whereas a cold launch tests the cached shell.
   await page.close();
   await disconnect();
   await assert.rejects(fetch(origin+'/'));
   page=await open();
   await unlock();
   const agenda=page.locator('#mobile-agenda');
   await agenda.waitFor();
   await page.evaluate(async()=>{
    const {localClock}=await import('./offline-notification-rules.mjs');
    const date=localClock(new Date()).date;
    db.calendarTasks.push({id:'agenda_task',date,title:'Preveri izmere',important:true,time:'09:45'});
    render();
   });
   await agenda.getByRole('button',{name:/Danes/}).click();
   await agenda.getByRole('button',{name:/Preveri izmere/}).click();
   assert.equal(await page.locator('input[name=title]').inputValue(),'Preveri izmere');
   await page.evaluate(()=>{
    closeModal();
    db.calendarTasks=db.calendarTasks.filter(t=>t.id!=='agenda_task');
    go('home');
   });
   await agenda.waitFor();
   assert.equal(await agenda.getByText('Preveri izmere').count(),0);
   assert.ok(await page.locator('.phone-test-warning').evaluate(e=>e.getBoundingClientRect().bottom<=document.getElementById('nav').getBoundingClientRect().top+1));
   await page.locator('#nav').getByRole('button',{name:'Koledar'}).click();
   const month=page.locator('.phone-month');
   assert.ok(await month.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
   const day=month.locator('[data-date]').nth(13);
   await day.click();
   await page.locator('.phone-day button').first().click();
   assert.equal(await page.locator('input[name=date]').inputValue(),await day.getAttribute('data-date'));
   await page.locator('input[name=title]').fill('Terenski ogled');
   await page.locator('input[name=title]').press('Enter');
   await page.locator('.phone-day').getByText(/Terenski ogled/).click();
   assert.equal(await page.locator('input[name=title]').inputValue(),'Terenski ogled');
   await page.evaluate(()=>{closeModal();go('home');});
   const title='Mobilni testni projekt';
   await page.getByRole('button',{name:'Nov projekt',exact:false}).first().click();
   await page.locator('#editor [name=name]').fill(title);
   await page.locator('#editor [name=clientName]').fill('Testna mobilna stranka');
   await page.getByRole('button',{name:'PRAZEN LIST',exact:true}).click();
   await page.getByLabel('Opis storitve').fill('Podest 120 x 80 cm');
   await page.getByLabel('Cena brez DDV').fill('125');
   await page.getByRole('button',{name:'＋ Dodaj predlogo',exact:true}).click();
   await page.getByRole('button',{name:'IMPALA',exact:true}).click();
   await page.getByRole('button',{name:'Shrani projekt',exact:true}).click();
   await page.getByRole('heading',{name:title,level:2,exact:true}).waitFor();
   await page.getByRole('button',{name:'Fotografije projekta',exact:true}).click();
   const camera=page.getByLabel('Fotografiraj',{exact:true});
   assert.equal(await camera.getAttribute('capture'),'environment');
   await camera.setInputFiles({name:'mobilni-test.png',mimeType:'image/png',buffer:img});
   await page.getByLabel('Dodaj slike ali datoteke',{exact:true}).setInputFiles({name:'mobilni-nacrt.pdf',mimeType:'application/pdf',buffer:pdf});
   await page.locator('img[alt="mobilni-test.png"]').waitFor();
   await page.getByText('mobilni-nacrt.pdf',{exact:true}).waitFor();
   await page.evaluate(()=>window.zagPreviewFlush());
   await page.close();
   page=await open();
   await unlock();
   const nav=page.locator('#nav');
   assert.equal(await nav.locator('button:visible').count(),4);
   await nav.getByRole('button',{name:'Več'}).click();
   await page.locator('#mobile-more').getByRole('button',{name:/Gmail/}).waitFor();
   await page.locator('#mobile-more').getByText('Zapri').click();
   await page.evaluate(()=>{
    db.clients.find(c=>c.name==='Testna mobilna stranka').phone='+386 40 123 456';
    go('clients');
   });
   const contact=page.locator('tr[data-client-search]').filter({hasText:'Testna mobilna stranka'});
   assert.equal(await contact.locator('a').getAttribute('href'),'tel:+38640123456');
   assert.ok(await contact.evaluate(row=>row.scrollWidth<=row.clientWidth+1));
   await nav.getByRole('button',{name:'Projekti',exact:true}).click();
   await page.getByRole('button',{name:'Zaključeni',exact:true}).click();
   await page.getByRole('button',{name:'Aktivni',exact:true}).click();
   assert.equal(await page.locator('.project-row').first().evaluate(row=>getComputedStyle(row).display),'grid');
   await page.getByText(title,{exact:true}).click();
   await page.getByRole('button',{name:'Fotografije projekta',exact:true}).click();
   await page.locator('img[alt="mobilni-test.png"]').waitFor();
   const actual=await page.evaluate(async()=>{
    const files=await window.zagPreviewPhotoList(selectedProjectId);
    return Object.fromEntries(await Promise.all(files.map(async file=>[file.name,[...new Uint8Array(await file.blob.arrayBuffer())]])));
   });
   assert.deepEqual(actual,{'mobilni-test.png':[...img],'mobilni-nacrt.pdf':[...pdf]});
   assert.deepEqual(await page.evaluate(()=>Object.keys(localStorage)),[]);
   assert.equal(await page.evaluate(()=>typeof window.zagPreviewCloudRead),'undefined');
   await page.getByRole('button',{name:'Mere',exact:true}).click();
   await page.getByRole('button',{name:/Natisni izmere/}).click();
   const measures=page.getByRole('dialog').filter({hasText:'PDF pripravljen'});
   const downloadedMeasures=page.waitForEvent('download');
   await measures.getByRole('link',{name:'Prenesi PDF'}).click();
   const result=await downloadedMeasures;
   assert.equal(result.suggestedFilename(),'Izmere - '+title+'.pdf');
   const measureBytes=await fs.readFile(await result.path());
   assert.equal((measureBytes.toString('latin1').match(/\/Type\s*\/Page\b/g)||[]).length,2,'Each template starts on its own PDF page');
   await measures.getByRole('button',{name:'Zapri'}).click();
   await page.locator('#nav button[onclick="go(\'home\')"]').click();
   await page.getByRole('button',{name:'Nova ponudba',exact:false}).first().click();
   const offer=page.locator('#docForm');
   await offer.locator('[name=offerClientName]').fill('Synthetic PDF client');
   await offer.getByRole('textbox',{name:'Opis',exact:true}).fill('Testna izdelava');
   await offer.locator('input[aria-label="Cena"]').fill('125');
   await page.getByRole('button',{name:/Natisni ponudbo/}).click();
   const exportDialog=page.getByRole('dialog').filter({hasText:'PDF pripravljen'});
   await exportDialog.waitFor({timeout:30000}).catch(async error=>{
    throw new Error('Offline PDF: '+await page.locator('#toast').textContent(),{cause:error});
   });
   const downloadPromise=page.waitForEvent('download');
   await exportDialog.getByRole('link',{name:'Prenesi PDF',exact:true}).click();
   const download=await downloadPromise;
   assert.match(download.suggestedFilename(),/^Ponudba .+\.pdf$/);
   const exported=await fs.readFile(await download.path());
   assert.equal(exported.subarray(0,5).toString(),'%PDF-');
   assert.ok(exported.length>500);
   await exportDialog.getByRole('button',{name:'Zapri'}).click();
   await offer.getByRole('button',{name:'Shrani ponudbo',exact:true}).click();
   const search=page.getByLabel('Poišči dokument');
   await search.fill('ni-zadetkov-999');
   assert.equal(await page.locator('.phone-docs tbody tr:visible').count(),0);
   await search.fill('synthetic pdf');
   const found=page.locator('.phone-docs tbody tr:visible');
   assert.equal(await found.count(),1);
   assert.ok(await found.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
   await found.locator('td').nth(1).click();
   await page.getByRole('button',{name:/Naredi račun/}).waitFor();
   await offer.getByRole('button',{name:/Dodaj postavko/}).click();
   assert.equal(await offer.locator('.phone-caption:visible').count(),6);
   assert.ok(await offer.locator('#itemrows').evaluate(el=>el.scrollWidth<=el.clientWidth+1&&el.clientWidth<innerWidth));
   await offer.locator('[aria-label="Opis"]').last().fill('Montaža');
   await offer.locator('[aria-label="Cena"]').last().fill('25');
   await offer.locator('[aria-label="Količina"]').last().fill('3');
   await offer.locator('[name=discount]').fill('10');
   await offer.locator('[name=vat]').selectOption('9.5');
   if(name==='Pixel 7')await page.getByRole('button',{name:/Naredi račun/}).click();
   else await offer.getByRole('button',{name:'Shrani in pripravi račun s postavkami'}).click();
   await page.getByRole('button',{name:'Izdaj račun',exact:true}).waitFor();
   assert.equal(await offer.locator('[name=number]').inputValue(),'');
   assert.equal(await offer.locator('[name=discount]').inputValue(),'10');
   assert.equal(await offer.locator('[name=vat]').inputValue(),'9.5');
   assert.match(await offer.locator('[aria-label="Opis"]').first().inputValue(),/Narejeno po ponudbi št.*Testna izdelava/);
   assert.equal(await offer.locator('[aria-label="Opis"]').last().inputValue(),'Montaža');
   assert.equal(await page.evaluate(()=>db.invoices.find(x=>x.offerClientName==='Synthetic PDF client').amount),180);
   assert.match(await offer.locator('#offerGross').innerText(),/197,10/);
   await page.evaluate(()=>{
    const c=db.clients.find(c=>c.name==='Testna mobilna stranka');
    db.invoices.push({id:'synthetic-qr',number:'004-26',date:'2026-12-01',dueDate:'2026-12-15',client:c.id,items:[{desc:'Testna polica',unit:'kos',qty:2,price:50}],discount:10,vat:22,status:'Poslano',amount:90});
    openDoc('invoices','synthetic-qr');
   });
   await page.getByRole('button',{name:/Natisni račun/}).click();
   const invoiceDownload=page.waitForEvent('download');
   await exportDialog.getByRole('link',{name:'Prenesi PDF'}).click();
   const invoice=await invoiceDownload;
   assert.equal(invoice.suggestedFilename(),'Račun 004-26.pdf');
   const bytes=await fs.readFile(await invoice.path());
   assert.equal((bytes.toString('latin1').match(/\/Type\s*\/Page\b/g)||[]).length,1);
   // Decode the entire final page at its printed size, including PDF placement.
   const rasterPrefix=await invoice.path()+'-printed';
   try{
    await exec('pdftoppm',['-r','150','-f','1','-l','1','-singlefile','-png',await invoice.path(),rasterPrefix]);
    const image=PNG.sync.read(await fs.readFile(rasterPrefix+'.png'));
    const code=jsQR(new Uint8ClampedArray(image.data),image.width,image.height);
    assert.ok(code,'UPN must be readable from the exported invoice');
    const fields=code.data.split('\n');
    assert.equal(fields[8],'00000010980');
    assert.equal(fields[15],'SI00004-26');
   }finally{await fs.rm(rasterPrefix+'.png',{force:true});}
   await page.close();
   // Only a memory sink is available. Never call a real notification API.
   await context.addInitScript(()=>{
    const pending=new Map();
    window.noticeTest={pending,requests:0};
    let display='prompt';
    window.Capacitor={isNativePlatform:()=>true,isPluginAvailable:name=>name==='LocalNotifications',
     Plugins:{LocalNotifications:{
      addListener:async(name,fn)=>{
       if(name!=='localNotificationActionPerformed')throw Error('wrong event');
       window.noticeTest.tap=fn;
       if(window.coldTap)fn(window.coldTap);
      },
      checkPermissions:async()=>({display:window.coldTap?'granted':display}),
      requestPermissions:async()=>{window.noticeTest.requests++;display='granted';return {display};},
      getPending:async()=>({notifications:[...pending.values()]}),
      schedule:async({notifications})=>notifications.forEach(n=>pending.set(n.id,n)),
      cancel:async({notifications})=>notifications.forEach(n=>pending.delete(n.id))
     }}};
   });
   page=await open();
   await unlock();
   const panel=page.locator('#mobile-reminders');
   await panel.locator('summary').click();
   assert.equal(await page.evaluate(()=>window.noticeTest.requests),0);
   await page.evaluate(async()=>{
    const {localClock}=await import('./offline-notification-rules.mjs');
    db.calendarTasks.push({id:'native_test',date:localClock(new Date(Date.now()+2*86400000)).date,title:'Zaseben vnos'});
    await window.zagPreviewSave(db);
   });
   await panel.getByRole('button',{name:'Vključi opomnike'}).click();
   await panel.getByText(/Načrtovanih terminov/).waitFor();
   assert.equal(await page.evaluate(()=>window.noticeTest.requests),1);
   assert.ok(await page.evaluate(()=>window.noticeTest.pending.size>0));
   await panel.getByRole('button',{name:'Preveri urnik telefona'}).click();
   await panel.getByText(/Potrjeni prihodnji termini/).click();
   await panel.getByRole('button',{name:/Zaseben vnos/}).waitFor();
   assert.equal(await page.evaluate(()=>window.noticeTest.requests),1);
   const appointment=await page.evaluate(async()=>{
    const {plan}=await import('./mobile-reminders.mjs');
    const {defaults}=await import('./offline-notification-rules.mjs');
    const task=db.calendarTasks.find(t=>t.id==='native_test');
    const row=plan({calendarTasks:[task]},defaults,Date.now())[0];
    return {id:row.id,at:row.schedule.at.getTime()};
   });
   await page.close();
   await context.addInitScript(({id,at})=>{
    const start=Date.now(),original=Date.now;
    Date.now=()=>at+1000+original()-start;
    window.coldTap={actionId:'tap',notification:{id}};
   },appointment);
   page=await open();
   const viewer=page.locator('#mobile-reminder-viewer');
   await page.locator('dialog[open] input[type=password]').waitFor();
   assert.equal(await viewer.count(),0);
   await unlock();
   await viewer.getByRole('button',{name:/Zaseben vnos/}).click();
   assert.equal(await page.locator('input[name=title]').inputValue(),'Zaseben vnos');
   await page.evaluate(()=>{
    document.querySelector('input[name=title]').value='Neshranjeno';
    window.noticeTest.tap(window.coldTap);
   });
   assert.equal(await viewer.isVisible(),false);
   assert.equal(await page.locator('input[name=title]').inputValue(),'Neshranjeno');
   await page.evaluate(()=>{closeModal();go('home');});
   await viewer.getByRole('button',{name:'Zapri'}).click();
   const reopened=page.locator('#mobile-reminders');
   await reopened.locator('summary').click();
   await reopened.getByText(/Pretekli termini zadnjih 7 dni/).click();
   await reopened.getByRole('button',{name:/Zaseben vnos/}).waitFor();
   await reopened.getByRole('button',{name:'Izključi opomnike'}).click();
   await reopened.getByText(/Opomniki so izklopljeni/).waitFor();
   assert.equal(await page.evaluate(()=>window.noticeTest.pending.size),0);
   assert.deepEqual(external,[]);
  }finally{await browser.close();}
 });
});
