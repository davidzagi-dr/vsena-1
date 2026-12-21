const {launch:launchElectron}=require('./smoke-launch.cjs');
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const assert=require('node:assert/strict');
async function isolateNetwork(page){
 let attempted=0;
 // An additional test guard. The packaged process must block these requests
 // first; the callback should never have to rescue the attempt.
 await page.context().route('https://hxvwahlwcyztwzomfupy.supabase.co/**',route=>{attempted++;return route.abort();});
 return ()=>attempted;
}
(async()=>{
 const profile=await fs.mkdtemp(path.join(os.tmpdir(),'kamen-cloud-'));
 let app;
 try{
  app=await launchElectron({args:['.','--cloud-preview','--user-data-dir='+profile],cwd:__dirname});
  const page=await app.firstWindow();const readIntercepted=await isolateNetwork(page);
  await page.locator('#login').waitFor({timeout:15000});
  await page.waitForFunction(()=>typeof window.supabase?.createClient==='function');
  assert.equal(await page.locator('#refresh').isDisabled(),true);
  const result=await page.evaluate(async()=>{
   const client=window.supabase.createClient('https://hxvwahlwcyztwzomfupy.supabase.co','sb_publishable_1ce2zfNQrTHfb4ag7dTLlw_nTcCLxJr',{auth:{persistSession:false,autoRefreshToken:false}});
   const {data,error,status}=await client.from('business_data').select('id').eq('id','windows-test');
   return {status,denied:!!error||Array.isArray(data)&&data.length===0};
  });
  assert.equal(result.status,0,'The native package must reject the request before a response exists');
  assert.equal(readIntercepted(),0);
  assert.ok(result.denied,'Anonymous access must not reveal business records');
  console.log('Cloud screen blocked external traffic natively',result.status);
  await app.close();app=null;
  app=await launchElectron({args:['.','--cloud-write-test','--user-data-dir='+profile],cwd:__dirname});
  const writePage=await app.firstWindow();const writeIntercepted=await isolateNetwork(writePage);
  const add=writePage.getByRole('button',{name:'Dodaj testni projekt'});
  await add.waitFor({timeout:15000});
  assert.equal(await add.isDisabled(),true);
  assert.equal(await writePage.locator('#login').isVisible(),true);
  assert.equal(new URL(writePage.url()).searchParams.get('workspace'),'windows-test');
  const denied=await writePage.evaluate(async()=>{
   const client=window.supabase.createClient('https://hxvwahlwcyztwzomfupy.supabase.co','sb_publishable_1ce2zfNQrTHfb4ag7dTLlw_nTcCLxJr',{auth:{persistSession:false,autoRefreshToken:false}});
   const {status}=await client.from('business_data').select('id').eq('id','windows-test');
   return status===0;
  });
  assert.equal(denied,true);
  assert.equal(writeIntercepted(),0);
  await writePage.evaluate(()=>{window.zagPreviewFlush=()=>new Promise(resolve=>{window.finishTestFlush=resolve;});});
  await app.evaluate(({BrowserWindow})=>{BrowserWindow.getAllWindows()[0].close();});
  await writePage.waitForFunction(()=>typeof window.finishTestFlush==='function');
  assert.equal(writePage.isClosed(),false);
  const closed=writePage.waitForEvent('close',{timeout:15000});
  await writePage.evaluate(()=>{setTimeout(()=>window.finishTestFlush(),100);});
  await closed;
  app=null;
  console.log('Close guard waited for local flush before closing');
  console.log('Isolated write screen loaded; project creation locked before login; anonymous test data access denied');
  app=await launchElectron({args:['.','--business-cloud-test','--user-data-dir='+profile],cwd:__dirname});
  const business=await app.firstWindow();await isolateNetwork(business);
  await business.getByRole('heading',{name:'TEST – povezava s Supabase'}).waitFor({timeout:15000});
  assert.equal(await business.locator('dialog').evaluate(el=>el.open),true);
  assert.equal(await business.locator('dialog input[name=email]').isVisible(),true);
  assert.equal(await business.locator('dialog input[name=vault]').getAttribute('minlength'),'12');
  assert.equal(await business.evaluate(()=>typeof window.zagPreviewSave),'undefined');
  assert.equal(new URL(business.url()).pathname,'/connected-test.html');
  console.log('Connected business entry loaded with locked login gate');
  // Replace the client only in this isolated test renderer; never send credentials or writes to the real API.
  await business.evaluate(()=>{
   let remote={data:{projects:[],clients:[],offers:[],invoices:[],calendarTasks:[],shoppingList:[],expenses:[],company:{name:'Synthetic company',defaultVat:22}},revision:0};
   window.testRemote=()=>structuredClone(remote);
   window.supabase.createClient=()=>({auth:{async signInWithPassword(){return {data:{user:{id:'mock-user'}}};},async getUser(){return {data:{user:{id:'mock-user'}}};},async signOut(){}},from(table){return {select(){return this;},eq(key,id){if(id!==(table==='app_users'?'mock-user':'windows-test'))throw Error('Unexpected workspace');return this;},async maybeSingle(){return {data:{user_id:'mock-user'}};},async single(){return {data:structuredClone(remote)};}};},async rpc(name,args){if(name!=='save_business_data'||args.p_id!=='windows-test'||args.p_revision!==remote.revision)throw Error('Unexpected write');remote={data:structuredClone(args.p_data),revision:remote.revision+1};return {data:remote.revision};}});
  });
  await business.locator('dialog input[name=email]').fill('mock@example.invalid');
  await business.locator('dialog input[name=loginPassword]').fill('mock-only-password');
  await business.locator('dialog input[name=vault]').fill('mock-vault-password-123');
  await business.getByRole('button',{name:'Prijava',exact:true}).click();
  await business.waitForFunction(()=>typeof window.zagPreviewSave==='function');
  assert.equal(await business.locator('dialog').evaluate(el=>el.open),false);
  await business.getByRole('button',{name:'Nov projekt',exact:false}).first().click();
  await business.locator('#editor [name=name]').fill('Synthetic preserved project');
  await business.locator('#editor [name=clientName]').fill('Synthetic project client');
  await business.locator('#editor [name=deadline]').fill(await business.evaluate(()=>today()));
  await business.locator('#editor [name=status]').selectOption('V izdelavi');
  await business.locator('.measurement-choice').getByText('PRAZEN LIST',{exact:true}).click();
  await business.locator('.measurement-editor textarea').fill('Synthetic paid work');
  await business.locator('.measurement-editor input').fill('100');
  await business.getByRole('button',{name:'Shrani projekt',exact:true}).click();
  await business.waitForFunction(()=>window.testRemote().data.projects.some(p=>p.name==='Synthetic preserved project'));
  const projectId=await business.evaluate(()=>window.testRemote().data.projects.find(p=>p.name==='Synthetic preserved project').id);
  // Real controls backed by the local mock transport. Nothing reaches the production project.
  assert.equal(await business.evaluate(id=>calendarEntries().some(x=>x.project&&x.id===id),projectId),true);
  await business.getByRole('button',{name:'Naredi ponudbo',exact:false}).click();
  const doc=business.locator('#docForm');
  assert.equal(await doc.locator('[name=offerClientName]').inputValue(),'Synthetic project client');
  assert.equal(Number((await doc.getByRole('textbox',{name:'Cena',exact:true}).inputValue()).replace(',','.')),100);
  assert.match(await doc.locator('[name=number]').inputValue(),/^0001-[0-9]{2}$/);
  await doc.locator('[name=discount]').fill('10');
  await doc.locator('[name=vat]').selectOption('22');
  await doc.locator('[name=status]').selectOption('Plačano');
  await doc.getByRole('button',{name:'Shrani ponudbo',exact:true}).click();
  const offerRow=business.locator('tr.project-row').filter({hasText:'Synthetic project client'});
  await offerRow.getByRole('button',{name:'Naredi račun',exact:true}).click();
  assert.equal(await doc.locator('[name=number]').inputValue(),'');
  assert.match(await doc.getByRole('textbox',{name:'Opis',exact:true}).first().inputValue(),/Narejeno po ponudbi št/);
  assert.equal(Number((await doc.getByRole('textbox',{name:'Cena',exact:true}).first().inputValue()).replace(',','.')),90);
  await business.evaluate(()=>{window.confirm=message=>{
   if(message!=='Potrdi izdajo računa. Številka bo trajna.')throw Error('Unexpected confirmation: '+message);
   return true;
  };});
  await doc.getByRole('button',{name:'Izdaj račun',exact:true}).click();
  await business.waitForFunction(()=>window.testRemote().data.invoices.some(x=>/^001-[0-9]{2}$/.test(x.number)));
  const invoice=(await business.evaluate(()=>window.testRemote().data.invoices))[0];
  const year=new Intl.DateTimeFormat('sl-SI',{year:'2-digit',timeZone:'Europe/Ljubljana'}).format(new Date());
  assert.equal(invoice.number,'001-'+year);
  assert.equal(invoice.sourceProjectId,projectId);
  assert.ok(!invoice.paidAt);
  assert.ok(await business.evaluate(()=>window.testRemote().data.offers[0].paidAt));
  assert.equal(invoice.status,'Poslano');assert.ok(invoice.issuedAt);
  const invoiceRow=business.locator('tr.project-row').filter({hasText:invoice.number});
  await invoiceRow.getByLabel('Spremeni status',{exact:true}).selectOption('Plačano');
  await business.waitForFunction(id=>window.testRemote().data.invoices.some(x=>x.id===id&&x.status==='Plačano'&&x.paidAt),invoice.id);
  assert.equal(await business.evaluate(()=>window.testRemote().data.offers[0].status),'Potrjeno');
  assert.equal(await business.evaluate(id=>calendarEntries().some(x=>x.project&&x.id===id),projectId),false);
  assert.equal(await business.evaluate(id=>window.testRemote().data.projects.find(x=>x.id===id).status,projectId),'Zaključeno');
  // Simulate a user later marking the same linked offer as paid again.
  await business.locator('#nav button[onclick="go(\'offers\')"]').click();
  await offerRow.getByLabel('Spremeni status',{exact:true}).selectOption('Plačano');
  await business.waitForFunction(()=>window.testRemote().data.offers[0].status==='Plačano');
  await business.locator('#nav button[onclick="go(\'home\')"]').click();
  const paid=business.locator('.stat').filter({hasText:'Plačani računi + ponudbe'});
  const amount=await paid.locator('strong').textContent();
  assert.equal(Number(amount.replace(/[^0-9,.-]/g,'').replace(',','.')),109.8);
  await paid.click();
  const paidRows=business.locator('tr.project-row');
  assert.equal(await paidRows.count(),1,'the linked offer must not be counted twice');
  assert.match(await paidRows.first().textContent(),new RegExp(invoice.number));
  await business.locator('#nav button[onclick="go(\'reports\')"]').click();
  const estimated=await business.locator('.stat').filter({hasText:'Ocenjeni rezultat poslovanja'}).locator('strong').textContent();
  assert.equal(Number(estimated.replace(/[^0-9,.-]/g,'').replace(',','.')),90);
  // Archive only a synthetic invoice. The next issue may not reuse that number.
  await business.evaluate(number=>{window.confirm=message=>{
   if(message==='Potrdi izdajo računa. Številka bo trajna.'||
    message.startsWith('Izdani račun bo umaknjen iz aktivnega seznama, vendar ohranjen v košu.')||
    message==='Premaknem »'+number+'« v koš? Zapis bo mogoče obnoviti.')return true;
   throw Error('Unexpected confirmation: '+message);
  };},invoice.number);
  await business.locator('#nav button[onclick="go(\'invoices\')"]').click();
  await invoiceRow.locator('button[title="Premakni v koš"]').click();
  await business.waitForFunction(id=>(window.testRemote().data.trash||[]).some(x=>x.type==='invoices'&&x.data.id===id),invoice.id);
  await business.locator('#nav button[onclick="go(\'home\')"]').click();
  await business.getByRole('button',{name:'Nov račun',exact:false}).first().click();
  await doc.locator('[name=offerClientName]').fill('Synthetic sequential invoice');
  await doc.getByRole('button',{name:'Dodaj poljubno postavko',exact:false}).click();
  await doc.getByRole('textbox',{name:'Opis',exact:true}).fill('Synthetic subsequent work');
  await doc.getByRole('textbox',{name:'Cena',exact:true}).fill('25');
  await doc.getByRole('button',{name:'Izdaj račun',exact:true}).click();
  await business.waitForFunction(number=>window.testRemote().data.invoices.some(x=>x.number===number),'002-'+year);
  await business.locator('tr.project-row td:first-child b').getByText('002-'+year,{exact:true}).waitFor();
  await business.locator('#nav button[onclick="go(\'trash\')"]').click();
  const archived=business.locator('tr.project-row').filter({hasText:invoice.number});
  await archived.getByRole('button',{name:'Obnovi',exact:false}).click();
  await business.waitForFunction(id=>{
   const data=window.testRemote().data;
   return data.invoices.some(x=>x.id===id&&x.status==='Plačano')&&!data.trash.some(x=>x.type==='invoices'&&x.data.id===id);
  },invoice.id);
  await business.locator('#nav button[onclick="go(\'invoices\')"]').click();
  const numbers=await business.locator('tr.project-row td:first-child b').allTextContents();
  assert.deepEqual(numbers,['002-'+year,'001-'+year]);
  assert.equal(await business.evaluate(id=>window.testRemote().data.invoices.find(x=>x.id===id).number,invoice.id),invoice.number);
  console.log('PASS: archive and restore preserve invoice number while subsequent issue receives the next number');
  const lastRevision=await business.evaluate(()=>window.testRemote().revision);
  console.log('PASS: user controls issue and pay an invoice from an offer; home and reports do not count the offer twice');
  console.log('Connected business login and save hook reached mocked isolated cloud');
  await app.close();app=null;
  app=await launchElectron({args:['.','--business-cloud-test','--user-data-dir='+profile],cwd:__dirname});
  const offline=await app.firstWindow();await isolateNetwork(offline);
  await offline.getByRole('button',{name:'Odpri brez interneta'}).waitFor();
  await offline.evaluate(()=>Object.defineProperty(navigator,'onLine',{configurable:true,get:()=>false}));
  await offline.locator('dialog input[name=email]').fill('mock@example.invalid');
  await offline.locator('dialog input[name=vault]').fill('mock-vault-password-123');
  await offline.getByRole('button',{name:'Odpri brez interneta'}).click();
  await offline.waitForFunction(()=>typeof window.zagPreviewPhotoList==='function'&&!document.querySelector('dialog').open);
  const restored=await offline.evaluate(id=>{
   const p=db.projects.find(x=>x.id===id),i=db.invoices.find(x=>x.sourceProjectId===id);
   return [p.status,p.measurements['PRAZEN LIST'].description,i.number,i.status,!!i.paidAt,
    i.client===p.client,projectFinancials(p).revenue,calendarEntries().some(x=>x.project&&x.id===id)];
  },projectId);
  assert.deepEqual(restored,['Zaključeno','Synthetic paid work',invoice.number,'Plačano',true,true,90,false]);
  console.log('PASS: paid project, measurements, invoice, calendar and single revenue survive offline restart');
  await offline.evaluate(async()=>{const next=structuredClone(db);next.projects.push({id:'offline-project',name:'Offline'});await window.zagPreviewSave(next);await window.zagPreviewFlush();});
  console.log('Cold offline unlock restored encrypted project data and saved local edits');
  const remoteBefore=await offline.evaluate(()=>structuredClone(db));
  // Restore the mock cloud baseline, excluding the locally queued project.
  remoteBefore.projects=remoteBefore.projects.filter(p=>p.id!=='offline-project');
  await app.close();app=null;
  app=await launchElectron({args:['.','--business-cloud-test','--user-data-dir='+profile],cwd:__dirname});
  const resumed=await app.firstWindow();await isolateNetwork(resumed);
  await resumed.getByRole('button',{name:'Prijava',exact:true}).waitFor();
  await resumed.evaluate(({data,revision})=>{
   let remote={data,revision};
   window.testRemote=()=>structuredClone(remote);
   window.supabase.createClient=()=>({auth:{async signInWithPassword(){return {data:{user:{id:'mock-user'}}};},async getUser(){return {data:{user:{id:'mock-user'}}};},async signOut(){}},from(table){return {select(){return this;},eq(key,id){if(id!==(table==='app_users'?'mock-user':'windows-test'))throw Error('Unexpected workspace');return this;},async maybeSingle(){return {data:{user_id:'mock-user'}};},async single(){return {data:structuredClone(remote)};}};},async rpc(name,args){if(name!=='save_business_data'||args.p_id!=='windows-test'||args.p_revision!==remote.revision)throw Error('Unexpected write');remote={data:structuredClone(args.p_data),revision:remote.revision+1};return {data:remote.revision};}});
  },{data:remoteBefore,revision:lastRevision});
  await resumed.locator('dialog input[name=email]').fill('mock@example.invalid');
  await resumed.locator('dialog input[name=loginPassword]').fill('mock-only-password');
  await resumed.locator('dialog input[name=vault]').fill('mock-vault-password-123');
  await resumed.getByRole('button',{name:'Prijava',exact:true}).click();
  await resumed.waitForFunction(()=>window.testRemote().data.projects.some(p=>p.id==='offline-project'));
  console.log('Offline project synchronized after reauthentication');


 }finally{if(app)await app.close();await fs.rm(profile,{recursive:true,force:true}).catch(()=>{});}
})().catch(e=>{console.error(e);process.exitCode=1;});
