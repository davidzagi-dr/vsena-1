const {launch:launchElectron}=require('./smoke-launch.cjs');
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
(async()=>{
 const profile=fs.mkdtempSync(path.join(os.tmpdir(),'zag-smoke-'));
 let app;
 const allowedConfirmations=[
  'Trajno izbrišem testno fotografijo?',
  'Premaknem projekt »Synthetic UI project« v koš? Projekt boš lahko obnovil.',
  'Zaključim projekt? Projekt bo odstranjen iz koledarja in premaknjen med zaključene projekte.',
 ];
 const deadline=setTimeout(()=>{console.error('Smoke exceeded 120 seconds');try{app?.process().kill();}finally{process.exit(1);}},120000);
 async function launch(){app=await launchElectron({args:['.', '--business-preview','--user-data-dir='+profile]});const page=await app.firstWindow();page.setDefaultTimeout(15000);if(process.platform==='linux'&&!process.env.DISPLAY){
  await page.evaluate(allowed=>{window.confirm=message=>{
   if(allowed.includes(message))return true;
   throw Error('Nepričakovano potrditveno okno: '+message);
  };},allowedConfirmations);
 }page.on('response',r=>{if(r.status()>=400)console.error('HTTP',r.status(),r.url());});page.on('dialog',async d=>{if(d.type()==='confirm'&&allowedConfirmations.includes(d.message())){await d.accept();return;}console.error('Unexpected dialog:',d.message());await d.dismiss();});page.on('pageerror',e=>console.error('Renderer:',e.message));page.on('console',m=>{if(m.type()==='error')console.error('Console:',m.text());});console.log('Preview URL:',page.url());console.log('Waiting for unlock');await page.locator('dialog input[type=password]').fill('synthetic-password-123');await page.locator('dialog button').click();await page.waitForFunction(()=>typeof window.zagPreviewPhotoSave==='function'&&!document.querySelector('dialog[open]'),null,{timeout:15000}).catch(async e=>{console.error('Unlock status:',await page.locator('dialog [role=status]').textContent().catch(()=>''));throw e;});console.log('Unlocked');return page;}
 try{
 let page=await launch();
 console.log('Creating project through UI');
 await page.getByRole('button',{name:'Nov projekt',exact:false}).first().click();
 await page.locator('#editor [name=name]').fill('Synthetic UI project');
 await page.locator('#editor [name=clientName]').fill('Synthetic UI client');
 await page.locator('#editor [name=objectLocation]').fill('Test location');
 const localDate=await page.evaluate(()=>new Date().toLocaleDateString('sv-SE'));
 await page.locator('#editor [name=deadline]').fill(localDate);
 await page.locator('#editor [name=status]').selectOption('V izdelavi');
 await page.locator('.measurement-choice').getByText('PRAZEN LIST',{exact:true}).click();
 await page.locator('.measurement-editor textarea').fill('Testna polica');
 await page.locator('.measurement-editor input').fill('500');
 await page.locator('.measurement-editor select').selectOption('9.5');
 assert.equal(await page.evaluate(()=>measurementArea({length:'133',width:'34',qty:'5'})),2.261);
 await page.getByRole('button',{name:'Dodaj predlogo',exact:false}).click();
 await page.locator('#add-measurement-template').getByRole('button',{name:'IMPALA',exact:true}).click();
 assert.equal(await page.evaluate(()=>Object.keys(draftMeasurements).length),2);
 const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a0ioAAAAASUVORK5CYII=','base64');
 const draftId=await page.evaluate(()=>pendingProjectAttachmentId);
 await page.getByLabel('Dodaj slike ali datoteke',{exact:true}).setInputFiles({name:'ui-photo.png',mimeType:'image/png',buffer:png});
 await page.locator('.project-attachment-list img[alt="ui-photo.png"]').waitFor();
 const draftPhoto=await page.evaluate(async id=>(await window.zagPreviewPhotoList(id))[0].id,draftId);
 await page.getByRole('button',{name:'Shrani projekt',exact:true}).click();
 await page.getByRole('heading',{name:'Synthetic UI project',exact:true,level:2}).waitFor();
 const projectId=await page.evaluate(()=>db.projects.find(x=>x.name==='Synthetic UI project').id);
 await page.getByRole('button',{name:'Mere',exact:true}).click();
 assert.equal(await page.evaluate(id=>db.projects.find(p=>p.id===id).measurements['PRAZEN LIST'].description,projectId),'Testna polica');
 assert.equal(await page.evaluate(id=>Object.keys(db.projects.find(p=>p.id===id).measurements).length,projectId),2);
 const printHtml=await page.evaluate(id=>printProjectMeasurements(false,true,id),projectId);
 assert.equal(typeof printHtml,'string');
 assert.ok(printHtml.includes('Synthetic UI client'));
 assert.ok(printHtml.includes('Test location'));
 const totals=await page.evaluate(id=>{const p=db.projects.find(p=>p.id===id);return [window.zagorcMeasurementPrice(p.measurements,false),window.zagorcMeasurementPrice(p.measurements,true),window.zagorcMeasurementPrice({'PRAZEN LIST':{price:'500',vatRate:'22'}},true)];},projectId);
 assert.ok(Math.abs(totals[0]-500)<0.001);
 assert.ok(Math.abs(totals[1]-547.5)<0.001);
 assert.ok(Math.abs(totals[2]-610)<0.001);
 await page.getByRole('button',{name:'Osnovni podatki',exact:true}).click();
 await page.getByRole('button',{name:'Fotografije projekta',exact:true}).click();
 await page.locator('.project-attachment-list img[alt="ui-photo.png"]').waitFor();
 assert.equal(await page.evaluate(async id=>(await window.zagPreviewPhotoList(id))[0].id,projectId),draftPhoto);
 assert.equal(await page.evaluate(async id=>(await window.zagPreviewPhotoList(id)).length,draftId),0);
 await page.evaluate(()=>window.zagPreviewFlush());
 assert.equal(await page.evaluate(async id=>(await window.zagPreviewPhotoList(id)).length,projectId),1);
 await page.getByLabel('Dodaj slike ali datoteke',{exact:true}).setInputFiles({name:'delete-photo.png',mimeType:'image/png',buffer:png});
 const deleteImage=page.locator('.project-attachment-list img[alt="delete-photo.png"]');
 await deleteImage.waitFor();
 const deletedId=await page.evaluate(async id=>(await window.zagPreviewPhotoList(id)).find(f=>f.name==='delete-photo.png').id,projectId);
 await deleteImage.locator('../..').locator('button[title="Izbriši prilogo"]').click();
 await deleteImage.waitFor({state:'detached'});
 await page.evaluate(()=>window.zagPreviewFlush());
 assert.equal(await page.evaluate(async id=>await window.zagPreviewPhotoLoad(id),deletedId),null);
 console.log('PASS: photo deleted through project UI');
 await page.getByRole('button',{name:'Osnovni podatki',exact:true}).click();
 console.log('PASS: photo uploaded through project UI');
 await page.getByRole('button',{name:'Naredi ponudbo',exact:false}).click();
 await page.getByRole('button',{name:'Naredi račun',exact:false}).click();
 await page.evaluate(()=>window.zagPreviewFlush());
 const ids=await page.evaluate(()=>{const p=db.projects.find(x=>x.name==='Synthetic UI project');const c=db.clients.find(x=>x.id===p.client);const o=db.offers.find(x=>x.sourceProjectId===p.id);const i=db.invoices.find(x=>x.sourceOfferId===o.id);return {p:p.id,c:c.id,o:o.id,i:i.id,client:c.name,number:i.number};});
 const financial=await page.evaluate(ids=>[db.offers.find(x=>x.id===ids.o),db.invoices.find(x=>x.id===ids.i)].map(x=>({amount:x.amount,vat:x.vat})),ids);
 assert.deepEqual(financial,[{amount:500,vat:9.5},{amount:500,vat:9.5}]);
 assert.equal(ids.client,'Synthetic UI client');assert.equal(ids.number,'');
 await page.waitForFunction(async ids=>{const {data}=await window.zagPreviewCloudRead();return data.projects.some(x=>x.id===ids.p)&&data.clients.some(x=>x.id===ids.c)&&data.offers.some(x=>x.id===ids.o)&&data.invoices.some(x=>x.id===ids.i)&&!Object.hasOwn(data,'previewPhotos')&&!Object.hasOwn(data,'previewPhotoDeletes');},ids,{timeout:45000});
 console.log('PASS: UI records reached simulated cloud without local photo metadata');
 console.log('UI project, client, offer and invoice draft created');
 console.log('Checking offline business navigation');
 for(const route of ['home','invoices','offers','projects','completed-projects','calendar','shopping','clients','expenses','reports','trash','settings']){
  await page.locator('#nav button[onclick="go(\''+route+'\')"]').click();
  assert.equal(await page.evaluate(()=>page),route);
  assert.ok(await page.locator('#app h1').textContent());
 }
 await page.locator('#nav button[onclick="go(\'shopping\')"]').click();
 await page.locator('#app input[name=name]').fill('Testno lepilo');
 await page.locator('#app input[name=quantity]').fill('5 kosov');
 await page.locator('#app form button[type=submit], #app form button.primary').first().click();
 await page.getByText('Testno lepilo',{exact:true}).waitFor();
 const shoppingId=await page.evaluate(()=>db.shoppingList.find(x=>x.name==='Testno lepilo').id);
 await page.locator('#app input[aria-label="Označi kupljeno"]').first().check();
 assert.equal(await page.evaluate(id=>db.shoppingList.find(x=>x.id===id).done,shoppingId),true);
 await page.evaluate(()=>window.zagPreviewFlush());
 console.log('PASS: offline navigation and shopping list');
 await page.evaluate(id=>moveProjectToTrash(id),projectId);
 assert.equal(await page.evaluate(id=>db.projects.some(x=>x.id===id),projectId),false);
 assert.equal(await page.evaluate(id=>db.trash.some(x=>x.type==='project'&&x.data.id===id),projectId),true);
 await page.evaluate(()=>go('trash'));
 await page.evaluate(id=>restoreProject(id),projectId);
 assert.equal(await page.evaluate(id=>db.projects.some(x=>x.id===id)&&!db.trash.some(x=>x.data?.id===id),projectId),true);
 await page.evaluate(()=>window.zagPreviewFlush());
 console.log('PASS: project trash and restoration');
 await page.evaluate(()=>{go('calendar');editCalendarTask(null,'2026-12-15');});
 await page.locator('form[onsubmit^="saveCalendarTask"] input[name=title]').fill('Testni ogled');
 await page.locator('form[onsubmit^="saveCalendarTask"] input[name=time]').fill('10:30');
 await page.locator('form[onsubmit^="saveCalendarTask"] input[name=place]').fill('Testni kraj');
 await page.getByRole('button',{name:'Shrani opravilo',exact:true}).click();
 const taskId=await page.evaluate(()=>db.calendarTasks.find(x=>x.title==='Testni ogled').id);
 await page.evaluate(id=>editCalendarTask(id),taskId);
 await page.locator('form[onsubmit^="saveCalendarTask"] input[name=title]').fill('Testni ogled spremenjen');
 await page.getByRole('button',{name:'Shrani opravilo',exact:true}).click();
 assert.equal(await page.evaluate(id=>db.calendarTasks.find(x=>x.id===id).title,taskId),'Testni ogled spremenjen');
 await page.evaluate(()=>window.zagPreviewFlush());
 console.log('PASS: calendar task creation and editing');
 const search=page.locator('#kamen-search input');
 await search.fill('Synthetic UI client');
 await page.locator('#kamen-search [role=region] button').filter({hasText:'Synthetic UI client'}).first().waitFor();
 await search.fill('ui-photo.png');
 await page.locator('#kamen-search [role=region] button').filter({hasText:'ui-photo.png'}).waitFor();
 await page.locator('#kamen-search [role=region] button').filter({hasText:'ui-photo.png'}).click();
 assert.equal(await page.evaluate(()=>selectedProjectId),projectId);
 console.log('PASS: shared global search finds clients and encrypted project attachments');
 const printChecks=await page.evaluate(ids=>{
 const offer=printDoc('offers',ids.o,null,true);
 const invoice=printDoc('invoices',ids.i,{...db.invoices.find(x=>x.id===ids.i),number:'999-26'},true);
 const payload=upnQrPayload({number:'999-26'},{iban:'SI56000000000000000',name:'TEST',address:'Test, Test'},547.5);
 const qr=qrcode(15,'M');qr.addData(payload,'Byte');qr.make();
 return {offer:offer.includes('PONUDBA'),invoice:invoice.includes('RAČUN'),amount:payload.split('\n')[8],reference:payload.split('\n')[15],image:qr.createDataURL(4,4).startsWith('data:image/'),local:invoice.includes('kamenzagi-dev://local/vendor/qrcode.js')};
 },ids);
 assert.deepEqual(printChecks,{offer:true,invoice:true,amount:'00000054750',reference:'SI00999-26',image:true,local:true});
 const printWindow=app.waitForEvent('window');
 await page.evaluate(ids=>{
 const draft={...db.invoices.find(x=>x.id===ids.i),number:'999-26'};
 const html=printDoc('invoices',ids.i,draft,true).replaceAll('window.print()','void 0');
 const w=window.open('','_blank');if(!w)throw Error('Print popup blocked');
 w.document.write(html);w.document.close();
 },ids);
 const printPage=await printWindow;
 await printPage.locator('.meta h2').filter({hasText:'999-26'}).waitFor();
 await printPage.waitForFunction(()=>{const img=document.getElementById('upn-qr');return img?.complete&&img.naturalWidth>0;});
 const pdf=await app.evaluate(async({BrowserWindow})=>{const child=BrowserWindow.getAllWindows().find(w=>w.getParentWindow());if(!child)throw Error('Missing print window');const bytes=await child.webContents.printToPDF({printBackground:true,pageSize:'A4'});return {header:bytes.subarray(0,5).toString(),size:bytes.length};});
 assert.equal(pdf.header,'%PDF-');assert.ok(pdf.size>1000);
 await printPage.close();
 console.log('PASS: shared document templates, offline QR generation and Electron PDF output');
 // Fill and submit the real shared invoice form; do not inject draft values.
 await page.locator('#nav button[onclick="go(\'home\')"]').click();
 await page.getByRole('button',{name:'Nov račun',exact:false}).first().click();
 const finance=page.locator('#docForm');
 await finance.getByRole('button',{name:'Prekliči',exact:true}).click();
 assert.equal(await page.evaluate(()=>page),'invoices','cancelling an invoice must return to the invoice list');
 await page.locator('#nav button[onclick="go(\'home\')"]').click();
 await page.getByRole('button',{name:'Nov račun',exact:false}).first().click();
 await finance.locator('[name=offerClientName]').fill('Synthetic finance client');
 await finance.locator('[name=offerClientAddress]').fill('Testna ulica 1');
 await finance.locator('[name=offerClientEmail]').fill('fixture@example.invalid');
 await finance.locator('#invoiceCatalogChoice').selectOption({label:await finance.locator('#invoiceCatalogChoice option').nth(1).textContent()});
 const catalogLine=finance.locator('#itemrows .invoicerows').first();
 await catalogLine.getByRole('textbox',{name:'Količina',exact:true}).fill('2');
 await finance.getByRole('button',{name:'Dodaj poljubno postavko',exact:false}).click();
 const manual=finance.locator('#itemrows .invoicerows').last();
 await manual.getByRole('textbox',{name:'Opis',exact:true}).fill('Synthetic manual service');
 await manual.getByRole('textbox',{name:'Cena',exact:true}).fill('250');
 await finance.locator('[name=discount]').fill('10');
 const gross=()=>finance.locator('#offerGross').evaluate(el=>el.textContent.replace(/[^0-9,.-]/g,'').replace(',','.'));
 await finance.locator('[name=vat]').selectOption('22');
 assert.equal(Number(await gross()),307.44);
 await finance.locator('[name=vat]').selectOption('9.5');
 assert.equal(Number(await gross()),275.94);
 await finance.locator('[name=taxMode]').selectOption('reverse');
 assert.equal(Number(await gross()),252);
 await finance.getByRole('button',{name:'Shrani osnutek',exact:true}).click();
 await page.getByText('Za 76.a člen vpiši ID za DDV naročnika',{exact:true}).waitFor();
 await finance.locator('[name=offerClientTax]').fill('SI00000000');
 await finance.getByRole('button',{name:'Shrani osnutek',exact:true}).click();
 await page.evaluate(()=>window.zagPreviewFlush());
 const financeData=await page.evaluate(()=>{
  const client=db.clients.find(c=>c.name==='Synthetic finance client');
  const draft=db.invoices.find(i=>i.client===client?.id);
  const html=printDoc('invoices',draft.id,{...draft,number:'998-26'},true);
  return {id:draft.id,client:client.email,discount:draft.discount,mode:draft.taxMode,vat:draft.vat,
   rows:draft.items.map(item=>[item.qty,item.price]),net:draft.amount,gross:totalDoc(draft),
   number:draft.number,status:draft.status,printedReverse:html.includes('76.a')};
 });
 assert.ok(financeData.id);
 assert.deepEqual(financeData,{id:financeData.id,client:'fixture@example.invalid',discount:10,mode:'reverse',vat:9.5,
  rows:[[2,15],[1,250]],net:252,gross:252,number:'',status:'Osnutek',printedReverse:true});
 console.log('PASS: invoice form, catalog and manual lines, discount, both VAT rates, reverse charge and draft persistence');

 const nav=route=>page.locator(`#nav button[onclick="go('${route}')"]`).click();
 const money=el=>Number(el.textContent.replace(/[^0-9,.-]/g,'').replace(',','.'));
 await nav('calendar');
 const calendarProject=page.locator(`#app button[onclick="openProject('${projectId}')"]`).filter({hasText:'Synthetic UI project'});
 await calendarProject.click();
 await page.getByRole('button',{name:'Zaključi projekt',exact:false}).click();
 await page.getByRole('button',{name:'Ponovno odpri projekt',exact:false}).waitFor();
 await nav('calendar');
 assert.equal(await calendarProject.count(),0,'Completed project must be removed from the calendar');
 await nav('projects');
 assert.equal(await page.getByText('Synthetic UI project',{exact:true}).count(),0);
 await nav('completed-projects');
 await page.getByText('Synthetic UI project',{exact:true}).click();
 await page.getByRole('button',{name:'Ponovno odpri projekt',exact:false}).click();
 await nav('calendar');
 await calendarProject.waitFor();
 await nav('completed-projects');
 assert.equal(await page.getByText('Synthetic UI project',{exact:true}).count(),0);
 console.log('PASS: project completion and reopening move the project between lists and update its calendar entry');

 const reportCost=page.locator('.stat').filter({has:page.getByText('Vneseni stroški',{exact:true})}).locator('strong');
 await nav('reports');
 const originalCost=await reportCost.evaluate(money);
 await nav('expenses');
 await page.getByRole('button',{name:'Dodaj novo',exact:false}).click();
 const expense=page.locator('#expenseForm');
 await expense.locator('[name=supplier]').fill('Synthetic fixture supplier');
 await expense.locator('[name=category]').fill('Material');
 await expense.locator('[name=desc]').fill('Synthetic fixture adhesive');
 await expense.locator('[name=projectId]').selectOption(projectId);
 await expense.locator('[name=amount]').fill('24,85');
 await expense.getByRole('button',{name:'Shrani strošek',exact:true}).click();
 await page.getByText('Synthetic fixture supplier',{exact:true}).click();
 assert.equal(await expense.locator('[name=projectId]').inputValue(),projectId);
 assert.equal(await expense.locator('[name=desc]').inputValue(),'Synthetic fixture adhesive');
 await expense.locator('[name=amount]').fill('37,90');
 await expense.getByRole('button',{name:'Shrani strošek',exact:true}).click();
 const expenseId=await page.evaluate(()=>db.expenses.find(x=>x.supplier==='Synthetic fixture supplier').id);
 await nav('reports');
 assert.equal(Math.round((await reportCost.evaluate(money)-originalCost)*100),3790);
 const projectReport=page.locator('#app tr').filter({has:page.getByRole('button',{name:'Synthetic UI project',exact:true})});
 assert.equal(await projectReport.locator('td').nth(2).evaluate(money),37.9);
 console.log('PASS: project-linked expense can be entered, edited and appears once in reports');

 await nav('settings');
 await page.getByRole('heading',{name:'Uporabniški račun',exact:true}).waitFor();
 const company=page.locator('form[onsubmit="saveSettings(event)"]');
 await company.locator('[name=name]').fill('Synthetic fixture business');
 await company.locator('[name=address]').fill('Testna ulica 8');
 await company.locator('[name=defaultVat]').fill('9.5');
 await company.getByRole('button',{name:'Shrani podatke',exact:true}).click();
 assert.equal(await company.locator('[name=address]').inputValue(),'Testna ulica 8');
 await page.getByRole('button',{name:'Nova storitev',exact:false}).click();
 const catalog=page.locator('tr').filter({has:page.getByRole('textbox',{name:'Storitev',exact:true})}).last();
 for(const [name,value] of [['Storitev','Synthetic edged stone'],['Zahtevnost','test'],['Enota','m']]){
  const field=catalog.getByRole('textbox',{name,exact:true});
  await field.fill(value);
  await field.press('Tab');
 }
 const price=catalog.getByRole('spinbutton',{name:'Cena',exact:true});
 await price.fill('37.90');
 await price.press('Tab');
 await nav('home');
 await page.getByRole('button',{name:'Nov račun',exact:false}).first().click();
 await finance.locator('#invoiceCatalogChoice').selectOption({label:await finance.locator('#invoiceCatalogChoice option').filter({hasText:'Synthetic edged stone'}).textContent()});
 const priced=finance.locator('#itemrows .invoicerows').last();
 assert.equal(Number((await priced.getByRole('textbox',{name:'Cena',exact:true}).inputValue()).replace(',','.')),37.9);
 assert.equal(await finance.locator('[name=vat]').inputValue(),'9.5');
 await finance.getByRole('button',{name:'Prekliči',exact:true}).click();
 assert.equal(await page.evaluate(id=>db.invoices.find(x=>x.id===id).items[0].price,financeData.id),15);
 console.log('PASS: edited settings and new catalog price flow into new invoices without changing prior drafts');

 // Check the shared web preferences UI without registering any real push device.
 await nav('settings');
 await page.evaluate(()=>{
  let denied=true;
  const subscription={endpoint:'https://fcm.googleapis.com/fcm/send/synthetic-only',unsubscribe(){throw Error('Do not change another account device');}};
  Object.defineProperty(navigator,'serviceWorker',{configurable:true,value:{register:async()=>{
   if(denied)throw Error('Service worker disabled in fixture');
   return {pushManager:{getSubscription:async()=>subscription}};
  }}});
  Object.defineProperty(window,'PushManager',{configurable:true,value:class {}});
  Object.defineProperty(window,'Notification',{configurable:true,value:class {}});
  const initial={enabled:true,days:2,time:'08:15'};
  const rules=Object.fromEntries(['project','deadline','task','important','invoice','backup'].map(k=>[k,{...initial}]));
  window.fixtureNotificationRequests=[];
  window.mountFixtureNotifications=kind=>{
   denied=kind==='denied';
   return window.kamenPush.mount(document.getElementById('kamen-push-panel'),async body=>{
    window.fixtureNotificationRequests.push(structuredClone(body));
    if(body.action==='settings')return {rules,active:false,occupied:!denied};
    if(body.action==='preferences')return {ok:true};
    throw Error('Unexpected fixture notification operation');
   },kind);
  };
 });
 await page.evaluate(()=>window.mountFixtureNotifications('denied'));
 const reminders=page.locator('#kamen-push-panel');
 await reminders.getByRole('status').filter({hasText:'Osebne nastavitve lahko vseeno shraniš'}).waitFor();
 const important=reminders.getByRole('group',{name:'Pomembna opravila'});
 await important.getByRole('checkbox').uncheck();
 await important.getByRole('spinbutton').fill('4');
 await important.locator('input[type=time]').fill('10:45');
 await reminders.getByRole('button',{name:'Shrani nastavitve obvestil'}).click();
 await reminders.getByRole('status').filter({hasText:'Nastavitve obvestil so shranjene.'}).waitFor();
 assert.deepEqual(await page.evaluate(()=>window.fixtureNotificationRequests[1].rules.important),{enabled:false,days:4,time:'10:45'});
 await page.evaluate(()=>window.mountFixtureNotifications('occupied'));
 await reminders.getByRole('status').filter({hasText:'drugega uporabnika'}).waitFor();
 assert.equal(await reminders.getByRole('button',{name:'Vključi obvestila na tej napravi'}).count(),0);
 assert.equal(await reminders.locator('fieldset').count(),6);
 console.log('PASS: personal web reminder preferences stay editable without changing another subscription');

 console.log('Saving snapshot and photo');await page.evaluate(async()=>{db.previewSmoke='synthetic';await window.zagPreviewSave(db);await window.zagPreviewPhotoSave('smoke-project',[new File(['test-photo'],'test.png',{type:'image/png'})]);await window.zagPreviewFlush();});
 assert.equal(await page.evaluate(async()=> (await window.zagPreviewPhotoList('smoke-project')).length),1);

 const disk=await page.evaluate(async()=>{
  const keys=Object.keys(localStorage);
  const stores=(await indexedDB.databases()).map(x=>x.name);
  let legacyStorageBlocked=false,legacyPhotoStoreBlocked=false;
  try{zagDesktopDisabledWebStorage.setItem('test','synthetic');}catch{legacyStorageBlocked=true;}
  try{await attachmentsDb();}catch{legacyPhotoStoreBlocked=true;}
  const raw=await new Promise((resolve,reject)=>{
   const open=indexedDB.open('kamenzagi-encrypted-offline',1);
   open.onerror=()=>reject(open.error);
   open.onsuccess=()=>{
    const db=open.result,tx=db.transaction('snapshots','readonly');
    const req=tx.objectStore('snapshots').getAll();
    tx.oncomplete=()=>{db.close();resolve(JSON.stringify(req.result));};
    tx.onerror=()=>{db.close();reject(tx.error);};
   };
  });
  return {keys,stores,legacyStorageBlocked,legacyPhotoStoreBlocked,raw};
 });
 assert.deepEqual(disk.keys,[],'Business preview must not persist to localStorage');
 assert.deepEqual(disk.stores,['kamenzagi-encrypted-offline'],'Attachments must not open the plaintext web database');
 assert.equal(disk.legacyStorageBlocked,true);
 assert.equal(disk.legacyPhotoStoreBlocked,true);
 assert.match(disk.raw,/ciphertext/);
 assert.doesNotMatch(disk.raw,/Synthetic fixture (supplier|business)|Synthetic edged stone/);
 assert.doesNotMatch(disk.raw,/Synthetic UI (project|client)|ui-photo\.png|test-photo/);
 console.log('PASS: offline business data and attachments bypass the plaintext web stores');
 console.log('Saved; restarting');await app.close();app=null;
 page=await launch();
 assert.equal(await page.evaluate(()=>db.previewSmoke),'synthetic');
 assert.equal(await page.evaluate(id=>db.calendarTasks.find(x=>x.id===id)?.title,taskId),'Testni ogled spremenjen');
 assert.equal(await page.evaluate(id=>db.shoppingList.find(x=>x.id===id)?.done,shoppingId),true);
 assert.equal(await page.evaluate(ids=>db.projects.some(x=>x.id===ids.p)&&db.clients.some(x=>x.id===ids.c)&&db.offers.some(x=>x.id===ids.o)&&db.invoices.some(x=>x.id===ids.i&&x.number===''),ids),true);
 assert.equal(await page.evaluate(id=>{const d=db.invoices.find(x=>x.id===id);return d?.number===''&&d?.amount===252&&d?.taxMode==='reverse';},financeData.id),true);
 assert.equal(await page.evaluate(id=>db.expenses.find(x=>x.id===id)?.amount,expenseId),37.9);
 await nav('settings');
 assert.equal(await page.locator('form[onsubmit="saveSettings(event)"] [name=name]').inputValue(),'Synthetic fixture business');
 assert.equal(await page.getByRole('textbox',{name:'Storitev',exact:true}).last().inputValue(),'Synthetic edged stone');
 console.log('PASS: UI-created business records survive restart');
 assert.equal(await page.evaluate(async id=>{const f=(await window.zagPreviewPhotoList(id))[0];return f.name==='ui-photo.png'&&f.blob.size>0;},projectId),true);
 assert.equal(await page.evaluate(async id=>await window.zagPreviewPhotoLoad(id),deletedId),null);
 assert.equal(await page.evaluate(async id=>(await window.zagPreviewPhotoList(id)).length,projectId),1);
 console.log('PASS: deleted photo stays deleted after restart');
 console.log('PASS: UI-uploaded project photo survives restart');
 assert.equal(await page.evaluate(async()=> (await (await window.zagPreviewPhotoList('smoke-project'))[0].blob.text())),'test-photo');
 console.log('PASS: Electron unlock, encrypted snapshot and photo survive restart');
 }finally{if(app)await app.close();fs.rmSync(profile,{recursive:true,force:true});clearTimeout(deadline);}
})().catch(e=>{console.error(e);process.exitCode=1;});
