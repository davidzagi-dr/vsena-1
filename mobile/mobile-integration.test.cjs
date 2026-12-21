const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const {createServer}=require('node:http');
const {once}=require('node:events');
const path=require('node:path');
const {test}=require('node:test');
const {chromium,devices}=require('playwright');
const {build}=require('./build-preview.cjs');

const key='sb_publishable_mobile_fixture';
const testPassword='synthetic-integration-password';
const vault='synthetic-encrypted-profile';
const users=Object.fromEntries(['a','b','pending'].map(id=>[id,{id:'mobile-'+id,email:id+'@example.invalid',aud:'authenticated',
 role:'authenticated',app_metadata:{},user_metadata:{},identities:[],created_at:'2026-12-01T00:00:00Z'}]));
const www=path.join(__dirname,'www-integration');
const headers={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8',
 '.css':'text/css','.svg':'image/svg+xml','.jpg':'image/jpeg','.webmanifest':'application/manifest+json'};
async function listen(fn){
 const server=createServer(fn);
 server.listen(0,'127.0.0.1');
 await once(server,'listening');
 return {server,origin:'http://127.0.0.1:'+server.address().port};
}
function stop(server){return new Promise(resolve=>{server.close(resolve);server.closeAllConnections();});}
async function waitFor(fn){
 for(let end=Date.now()+15000;Date.now()<end;){
  if(fn())return;
  await new Promise(resolve=>setTimeout(resolve,150));
 }
 throw Error('Fixture synchronization timed out.');
}

test('mobile integration cannot accidentally generate a production or ambiguous backend',async()=>{
 await assert.rejects(build({integration:true,env:{}}),/explicit non-production/);
 await assert.rejects(build({integration:true,env:{KAMENZAGI_INTEGRATION_BUILD:'1',
  KAMENZAGI_ISOLATED_ORIGIN:'https://hxvwahlwcyztwzomfupy.supabase.co',
  KAMENZAGI_ALLOWED_STAGING_ORIGIN:'https://hxvwahlwcyztwzomfupy.supabase.co',KAMENZAGI_ISOLATED_PUBLIC_KEY:key}}),/loč(en|eni)/i);
});

test('two mobile profiles use the real isolated SDK and reconcile offline records after reauthentication',async t=>{
 const errors=[],writes=[],objects=new Map();
 let revoked=null,revokeOnRead=false;
 let lostUploadResponse=false;
 let deletionWrites=0;
 const deletions=new Map();
 let state={revision:0,data:{projects:[],clients:[],offers:[],invoices:[],expenses:[],calendarTasks:[],shoppingList:[],trash:[]}};
 const {server:backend,origin}=await listen(async(req,res)=>{
  res.setHeader('content-type','application/json');res.setHeader('access-control-allow-origin','*');
  res.setHeader('access-control-allow-methods','GET,POST,OPTIONS');
  res.setHeader('access-control-allow-headers',req.headers['access-control-request-headers']||'*');
  if(req.method==='OPTIONS'){res.writeHead(204).end();return;}
  try{
   assert.equal(req.headers.apikey,key);
   const url=new URL(req.url,origin);
   const who=/^Bearer fixture-access-(a|b|pending)$/.exec(req.headers.authorization||'')?.[1];
   const response=data=>res.end(JSON.stringify(data));
   const parts=[];for await(const chunk of req)parts.push(chunk);
   const raw=Buffer.concat(parts),body=raw.length&&String(req.headers['content-type']).includes('json')?JSON.parse(raw):null;
   if(url.pathname==='/auth/v1/token'){
    assert.equal(url.searchParams.get('grant_type'),'password');
    const id=Object.keys(users).find(id=>users[id].email===body.email);
    assert.ok(id);assert.equal(body.password,testPassword);
    return response({access_token:'fixture-access-'+id,refresh_token:'fixture-refresh-'+id,expires_in:3600,token_type:'bearer',user:users[id]});
   }
   assert.ok(who,'Requires a fixture user');
   if(url.pathname==='/auth/v1/logout'){res.writeHead(204).end();return;}
   if(url.pathname==='/auth/v1/user')return response(users[who]);
   if(url.pathname==='/rest/v1/app_users'){
    assert.equal(url.searchParams.get('user_id'),'eq.'+users[who].id);
    return response(who==='pending'||who===revoked?[]:[{user_id:users[who].id}]);
   }
   assert.notEqual(who,'pending');
   if(url.pathname==='/functions/v1/drive-backup'){
    if(who!=='a'){res.writeHead(403).end();return;}
    const stamp='2026-12-20T01:00:00Z';
    if(body.action==='status')return response({connected:true,lastSuccessAt:stamp});
    assert.equal(body.action,'restore-trial');
    assert.ok([0,5].includes(body.start));
    assert.equal(body.stamp,body.start?stamp:undefined);
    return response({ok:true,stamp,total:6,checked:body.start?6:5,counts:{clients:1,projects:1,offers:1,invoices:1,trash:0}});
   }
   if(url.pathname==='/functions/v1/gmail-api'){
    const headers=[{name:'Subject',value:'Inbox '+who},{name:'From',value:'sender@example.invalid'}];
    const message={id:'mail-'+who,labelIds:['INBOX','UNREAD'],headers,snippet:'Fixture'};
    if(body.action==='signature')return response({ok:true,signature:'<b>Podpis '+who+'</b><br>Test<script>bad()</script><img src="https://invalid.invalid/pixel">'});
    if(body.action==='status')return response({ok:true,connected:true,email:users[who].email});
    if(body.action==='unreadCount')return response({ok:true,count:1});
    if(body.action==='list')return response({ok:true,messages:body.q==='missing'?[]:[message]});
    assert.equal(body.action,'read');
    assert.equal(body.id,message.id);
    return response({ok:true,message:{...message,payload:{headers,mimeType:'text/plain',body:{data:Buffer.from('Private '+who).toString('base64url')}}}});
   }
   if(url.pathname==='/rest/v1/business_data'){
    assert.equal(url.searchParams.get('id'),'eq.windows-test');
    if(revokeOnRead&&who==='a'){revokeOnRead=false;revoked=who;}
    return response(state);
   }
   if(url.pathname==='/rest/v1/rpc/save_business_data'){
    assert.equal(body.p_id,'windows-test');
    if(body.p_revision!==state.revision){res.writeHead(409).end(JSON.stringify({message:'SYNC_CONFLICT'}));return;}
    state={revision:state.revision+1,data:body.p_data};
    writes.push(who);
    return response(state.revision);
   }
   if(url.pathname==='/rest/v1/windows_test_attachment_deletions'){
    if(req.method==='GET'){
     const project=url.searchParams.get('project_id');
     assert.ok(project?.startsWith('eq.'));
     return response([...deletions.values()].filter(row=>'eq.'+row.project_id===project).map(row=>({attachment_id:row.attachment_id})));
    }
    assert.equal(req.method,'POST');
    assert.ok(objects.has(body.project_id+'/'+body.attachment_id));
    const k=body.project_id+'/'+body.attachment_id;
    deletionWrites++;
    if(deletions.has(k)){res.writeHead(409).end(JSON.stringify({code:'23505',message:'Duplicate deletion'}));return;}
    deletions.set(k,body);res.writeHead(201).end();return;
   }
   if(url.pathname==='/storage/v1/object/list/windows-test-attachments'){
    assert.equal(req.method,'POST');
    return response([...objects.keys()].filter(k=>k.startsWith(body.prefix+'/'))
     .map(k=>({id:k,name:k.split('/')[1],metadata:{mimetype:'image/png'}})));
   }
   if(url.pathname.startsWith('/storage/v1/object/info/windows-test-attachments/')){
    const k=url.pathname.split('/windows-test-attachments/')[1];
    if(!objects.has(k)){res.writeHead(404).end(JSON.stringify({message:'Not available'}));return;}
    return response({id:k,metadata:objects.get(k).metadata});
   }
   if(/^\/storage\/v1\/object\/(authenticated\/)?windows-test-attachments\//.test(url.pathname)){
    const k=url.pathname.split('/windows-test-attachments/')[1];
    if(req.method==='GET'){
     if(!objects.has(k)){res.writeHead(404).end(JSON.stringify({message:'Not available'}));return;}
     res.setHeader('content-type','image/png');return res.end(objects.get(k).bytes);
    }
    assert.equal(req.method,'POST');assert.equal(req.headers['x-upsert'],'false');
    const form=await new Response(raw,{headers:{'content-type':req.headers['content-type']}}).formData();
    const bytes=Buffer.from(await form.get('').arrayBuffer()),metadata=JSON.parse(form.get('metadata'));
    assert.deepEqual(bytes,png);
    assert.deepEqual(metadata,{originalFilename:'mobile-offline.png'});
    if(objects.has(k)){
     assert.deepEqual(objects.get(k),{bytes,metadata},'Retry must preserve existing bytes and metadata');
     res.writeHead(409).end(JSON.stringify({statusCode:'409',error:'Duplicate',message:'The resource already exists'}));return;
    }
    objects.set(k,{bytes,metadata});
    // Storage accepted the bytes, but the client never received the acknowledgement.
    if(!lostUploadResponse){lostUploadResponse=true;res.destroy();return;}
    return response({Key:'windows-test-attachments/'+k});
   }
   throw Error('Unexpected request: '+url.pathname);
  }catch(error){errors.push(error.message);res.writeHead(400).end(JSON.stringify({message:'Fixture rejected request'}));}
 });
 t.after(()=>stop(backend));
 await build({integration:true,env:{KAMENZAGI_INTEGRATION_BUILD:'1',KAMENZAGI_ISOLATED_ORIGIN:origin,KAMENZAGI_ISOLATED_PUBLIC_KEY:key}});
 const html=await fs.readFile(path.join(www,'index.html'),'utf8');
 assert.ok(html.includes("connect-src 'self' "+origin+';'));
 assert.ok(!html.includes('hxvwahlwcyztwzomfupy'));
 const {server,origin:frontend}=await listen(async(req,res)=>{
  try{
   const url=new URL(req.url,frontend);
   const relative=url.pathname==='/'?'index.html':decodeURIComponent(url.pathname.slice(1));
   const file=path.resolve(www,relative);
   if(!file.startsWith(www+path.sep))throw Error('Invalid fixture path');
   const body=await fs.readFile(file);
   res.writeHead(200,{'content-type':headers[path.extname(file)]||'application/octet-stream','cache-control':'no-store'}).end(body);
  }catch{res.writeHead(404).end();}
 });
 t.after(()=>stop(server));
 const browser=await chromium.launch(process.env.KAMENZAGI_CHROMIUM_PATH?{executablePath:process.env.KAMENZAGI_CHROMIUM_PATH}:{});
 t.after(()=>browser.close());
 const external=[];
 async function profile(device){
  const context=await browser.newContext(devices[device]);
  await context.route(url=>/^https?:$/.test(url.protocol)&&![frontend,origin].includes(url.origin),route=>{
    external.push(route.request().url());return route.abort();
  });
  const page=await context.newPage();page.setDefaultTimeout(15000);
  await page.goto(frontend+'/');
  await page.waitForFunction(()=>navigator.serviceWorker.controller!==null);
  return {context,page};
 }
 async function signIn(page,id,{offline=false,denied=false}={}){
  const gate=page.locator('dialog[open]');
  await gate.getByRole('heading',{name:'MOBILNI TEST – ločena prijava'}).waitFor();
  assert.equal(await gate.getByRole('button',{name:'Prijava z Google',exact:true}).count(),0);
  await gate.locator('[name=email]').fill(users[id].email);
  await gate.locator('[name=vault]').fill(vault);
  if(!offline)await gate.locator('[name=loginPassword]').fill(testPassword);
  await gate.getByRole('button',{name:offline?'Odpri brez interneta':'Prijava',exact:true}).click();
  if(denied){await gate.getByRole('status').filter({hasText:'ni odobren'}).waitFor();return;}
  await gate.waitFor({state:'hidden'});
 }
 async function addProject(page,name){
  await page.getByRole('button',{name:'Nov projekt',exact:false}).first().click();
  await page.locator('#editor [name=name]').fill(name);
  await page.locator('#editor [name=clientName]').fill('Synthetic client '+name);
  await page.getByRole('button',{name:'Shrani projekt',exact:true}).click();
  await page.getByRole('heading',{name,level:2,exact:true}).waitFor();
  await page.evaluate(()=>window.zagPreviewFlush());
 }
 const rejected=await profile('Pixel 7');
 await signIn(rejected.page,'pending',{denied:true});
 assert.equal(await rejected.page.evaluate(()=>typeof window.zagPreviewSave),'undefined');
 await rejected.context.close();
 const a=await profile('Pixel 7'),b=await profile('iPhone 13');
 const png=Buffer.from(await a.page.evaluate(()=>{
  const canvas=document.createElement('canvas');
  canvas.width=480;canvas.height=300;
  const ctx=canvas.getContext('2d');
  ctx.fillStyle='#336688';ctx.fillRect(0,0,480,300);
  ctx.fillStyle='white';ctx.font='32px sans-serif';ctx.fillText('Testna fotografija',80,160);
  return canvas.toDataURL().split(',')[1];
 }),'base64');
 await signIn(b.page,'b');
 const extra=await profile('Pixel 7');
 await signIn(extra.page,'a');
 await extra.page.evaluate(()=>go('settings'));
 revokeOnRead=true;
 await extra.page.locator('#shared-connection button').click();
 const lock=extra.page.locator('#access-lock');
 await lock.waitFor();
 await extra.page.keyboard.press('Escape');
 assert.equal(await lock.isVisible(),true);
 assert.equal(await extra.page.locator('#app').isVisible(),false);
 assert.equal(await extra.page.evaluate(email=>localStorage.getItem('windows-test-user:'+email),users.a.email),null);
 await b.page.evaluate(()=>go('settings'));
 await b.page.locator('#shared-connection button').click();
 await b.page.locator('#shared-connection').getByText(/Različica 0/).waitFor();
 assert.equal(await b.page.locator('#access-lock').count(),0);
 await b.page.getByRole('button',{name:'Preveri zadnjo kopijo'}).click();
 await b.page.locator('#zag-drive-result').getByText(/samo odobrenemu skrbniku/).waitFor();
 await b.page.evaluate(()=>go('home'));
 await lock.getByRole('button').click();
 await extra.page.locator('dialog[open] [name=email]').waitFor();
 await extra.context.close();
 revoked=null;
 await signIn(a.page,'a');
 for(const [device,who] of [[a,'a'],[b,'b']]){
  const page=device.page;
  await page.evaluate(()=>go('gmail'));
  await page.locator('#zg-messages').getByText('Inbox '+who,{exact:true}).click();
  await page.locator('#zg-messages').getByText('Private '+who,{exact:true}).waitFor();
  assert.equal(await page.locator('#zg-email').innerText(),users[who].email);
  assert.equal(await page.getByRole('button',{name:'Odgovori',exact:true}).count(),0);
  await page.locator('#zg-search').fill('missing');
  await page.locator('#zg-messages').getByText('V tej mapi ni sporočil.',{exact:true}).waitFor();
  await page.evaluate(()=>go('home'));
 }
 await a.page.evaluate(()=>go('settings'));
 const drive=a.page.locator('#zag-backup-panel');
 await drive.getByRole('button',{name:'Preveri zadnjo kopijo'}).click();
 await drive.getByText(/Zadnja uspešna kopija:.*2026/).waitFor();
 await drive.getByRole('button',{name:'Poskusna obnovitev'}).click();
 await drive.getByText(/Poskusna obnovitev uspela.*Preverjene datoteke: 6/).waitFor();
 const check=a.page.locator('#shared-connection');
 await check.getByRole('button',{name:'Preveri povezavo'}).click({timeout:5000});
 await check.getByText('Različica 0',{exact:false}).waitFor({timeout:5000});
 assert.match(await check.innerText(),/Projekti.*0.*0.*enako/);
 assert.deepEqual(writes,[]);
 await a.page.evaluate(()=>go('home'));
 await check.waitFor({state:'detached',timeout:5000});
 async function testStorageFailure(page,value){
  await page.evaluate(async note=>{
   const original=IDBObjectStore.prototype.put;
   IDBObjectStore.prototype.put=function(data,key){
    if(String(key).includes('business-cloud-test')){
     IDBObjectStore.prototype.put=original;
     throw new DOMException('Synthetic quota failure','QuotaExceededError');
    }
    return original.apply(this,arguments);
   };
   db.projects[0].notes=note;
   try{await window.zagPreviewSave(db);throw Error('Expected write failure');}
   catch(e){if(e.name!=='QuotaExceededError')throw e;}
   finally{IDBObjectStore.prototype.put=original;}
  },value);
  const warning=page.locator('#kz-save-warning');
  await warning.getByText(/ni dovolj prostora/).waitFor();
  await assert.rejects(page.evaluate(()=>window.zagPreviewFlush()),/Synthetic quota failure/);
  assert.equal(await page.evaluate(()=>window.dispatchEvent(new Event('beforeunload',{cancelable:true}))),false);
  await warning.getByRole('button',{name:'Ponovi shranjevanje'}).click();
  await warning.waitFor({state:'hidden'});
  await page.evaluate(()=>window.zagPreviewFlush());
  assert.equal(await page.evaluate(()=>window.dispatchEvent(new Event('beforeunload',{cancelable:true}))),true);
 }
 async function openDraft(page){
  await page.evaluate(()=>go('gmail'));
  await page.getByRole('button',{name:'Pripravi sporočilo'}).click();
  return page.locator('#zg-compose');
 }
 const draftA=await openDraft(a.page);
 await draftA.locator('[data-signature]').getByText(/Podpis a/).waitFor();
 await draftA.locator('textarea').fill('Private draft A');
 await draftA.locator('input[type=email]').fill('a@example.invalid');
 await draftA.locator('#zg-local-files').setInputFiles({name:'private.png',mimeType:'image/png',buffer:png});
 await draftA.getByText('Osnutek shranjen na napravi.').waitFor();
 await a.page.evaluate(()=>go('home'));
 await a.context.setOffline(true);
 await addProject(a.page,'Mobile offline record A');
 await testStorageFailure(a.page,'Recovered after quota');
 await a.page.getByRole('button',{name:'Fotografije projekta',exact:true}).click();
 await a.page.getByLabel('Fotografiraj',{exact:true}).setInputFiles({name:'mobile-offline.png',mimeType:'image/png',buffer:png});
 await a.page.locator('img[alt="mobile-offline.png"]').waitFor();
 await a.page.evaluate(()=>window.zagPreviewFlush());
 await a.page.locator('.mobile-sync').getByText(/Priponke za prenos: 1/).waitFor();
 assert.equal(state.revision,0);
 assert.equal(objects.size,0);
 await a.page.close();
 const local=await a.context.newPage();
 local.setDefaultTimeout(15000);
 await local.goto(frontend+'/');
 await signIn(local,'a',{offline:true});
 await local.locator('.mobile-sync').getByText(/Priponke za prenos: 1/).waitFor();
 assert.equal(await local.evaluate(()=>db.projects[0].notes),'Recovered after quota');
 await testStorageFailure(local,'Local retry survived restart');
 const restoredDraft=await openDraft(local);
 assert.equal(await restoredDraft.locator('textarea').inputValue(),'Private draft A');
 assert.equal(await restoredDraft.locator('input[type=email]').inputValue(),'a@example.invalid');
 assert.equal(await restoredDraft.locator('[data-signature]').textContent(),'Podpis a\nTest');
 assert.deepEqual(await local.evaluate(async()=>[...new Uint8Array(await window.draftDeviceFiles.get()[0].arrayBuffer())]),[...png]);
 await local.evaluate(()=>go('projects'));
 await local.getByText('Mobile offline record A',{exact:true}).click();
 await local.getByRole('button',{name:'Fotografije projekta',exact:true}).click();
 await local.locator('img[alt="mobile-offline.png"]').waitFor();
 await local.close();
 await addProject(b.page,'Mobile online record B');
 await waitFor(()=>state.data.projects.some(x=>x.name==='Mobile online record B'));
 await a.context.setOffline(false);
 const reconnected=await a.context.newPage();
 reconnected.setDefaultTimeout(15000);
 await reconnected.goto(frontend+'/');
 await signIn(reconnected,'a');
 await waitFor(()=>state.data.projects.some(x=>x.name==='Mobile offline record A'));
 await waitFor(()=>objects.size===1);
 assert.equal(lostUploadResponse,true);
 assert.equal(state.data.projects.find(p=>p.name==='Mobile offline record A').notes,'Local retry survived restart');
 // Reopen the profile to exercise recovery from a lost upload acknowledgement.
 await reconnected.close();
 const recovered=await a.context.newPage();
 recovered.setDefaultTimeout(15000);
 await recovered.goto(frontend+'/');
 await signIn(recovered,'a');
 await recovered.evaluate(()=>window.zagPreviewFlush());
 assert.equal(objects.size,1);
 assert.deepEqual(state.data.projects.map(x=>x.name).sort(),['Mobile offline record A','Mobile online record B']);
 assert.deepEqual(writes,['b','a']);
 assert.equal(await recovered.evaluate(()=>Object.values(localStorage).some(x=>x.includes('fixture-refresh')||x.includes('fixture-access'))),false);
 await b.page.close();
 const synced=await b.context.newPage();
 synced.setDefaultTimeout(15000);
 await synced.goto(frontend+'/');
 await signIn(synced,'b');
 await synced.evaluate(()=>go('projects'));
 await synced.getByText('Mobile offline record A',{exact:true}).click();
 await synced.getByRole('button',{name:'Fotografije projekta',exact:true}).click();
 await synced.locator('img[alt="mobile-offline.png"]').waitFor();
 assert.deepEqual(await synced.evaluate(async()=>{
  const files=await window.zagPreviewPhotoList(selectedProjectId);
  return [...new Uint8Array(await files[0].blob.arrayBuffer())];
 }),[...png]);
 // Prepare only in the renderer. No Gmail mutations or business saves.
 await synced.evaluate(()=>{
  const record={offerClientName:'Test',date:'2026-12-10',due:'2026-12-20',vat:22,items:[{desc:'Kamen',qty:1,price:100,unit:'kos'}]};
  db.offers.push({...record,id:'of',number:'0001-26'});
  db.invoices.push({...record,id:'inv',number:'001-26',status:'Plačano'},{...record,id:'draft',number:''});
  go('gmail');
 });
 await synced.getByRole('button',{name:'Pripravi sporočilo'}).click();
 const compose=synced.locator('#zg-compose');
 await compose.locator('input[type=email]').fill('test@example.invalid');
 await compose.locator('textarea').fill('Testna izmera');
 await compose.getByRole('button',{name:/Računi/}).click();
 await compose.locator('[data-doc-id=draft]').click();
 const mailPreview=compose.getByRole('button',{name:'Predogled sporočila'});
 await mailPreview.click();
 await compose.getByText(/Najprej izdaj račun/).waitFor({timeout:4000});
 await compose.locator('[data-doc-id=draft]').click();
 await compose.locator('[data-doc-id=inv]').click();
 await compose.getByRole('button',{name:/Ponudbe/}).click();
 await compose.locator('[data-doc-id=of]').click();
 await compose.getByRole('button',{name:/Projekti/}).click();
 await compose.locator('summary').filter({hasText:'Mobile offline record A'}).click();
 await compose.locator('[data-mail-file]').click();
 await mailPreview.click();
 const review=synced.locator('#local-mail-review');
 await synced.waitForFunction(()=>document.querySelector('#local-mail-review')||!document.querySelector('[data-mail-status]').textContent.includes('Pripravljam'));
 assert.equal(await review.isVisible(),true,await compose.locator('[data-mail-status]').textContent());
 assert.match(await review.innerText(),/Testna izmera/);
 assert.match(await review.innerText(),/Podpis b/);
 assert.equal(await review.locator('img').count(),1);
 for(const name of ['Račun 001-26.pdf','Ponudba 0001-26.pdf','mobile-offline.pdf']){
  await review.getByRole('button',{name,exact:false}).click();
  const link=synced.getByRole('link',{name:'Prenesi PDF'});
  const pendingDownload=synced.waitForEvent('download');
  await link.click();
  const file=await pendingDownload;
  assert.equal(file.suggestedFilename(),name);
  const bytes=await fs.readFile(await file.path());
  assert.ok(bytes.subarray(0,5).toString()==='%PDF-'&&bytes.includes('%%EOF')&&bytes.includes('/Subtype /Image')&&bytes.length>10000,name);

  await synced.locator('dialog[open]').filter({hasText:'PDF pripravljen'}).getByRole('button',{name:'Zapri'}).click();
 }
 await review.getByRole('button',{name:'Nazaj na urejanje'}).click();
 await compose.locator('#zg-local-files').setInputFiles({name:'invalid.pdf',mimeType:'application/pdf',buffer:Buffer.from('bad')});
 await compose.locator('[data-mail-file]').click();
 await compose.getByRole('button',{name:/Ponudbe/}).click();
 await compose.locator('[data-doc-id=of]').click();
 await compose.getByRole('button',{name:/Računi/}).click();
 await compose.locator('[data-doc-id=inv]').click();
 await mailPreview.click();
 await compose.getByText(/Neveljaven PDF/).waitFor();
 synced.once('dialog',prompt=>prompt.accept());
 await compose.getByRole('button',{name:'Počisti osnutek'}).click();
 assert.equal(await compose.locator('textarea').inputValue(),'');
 assert.equal(await compose.locator('input[type=email]').inputValue(),'');
 await synced.evaluate(()=>{db.offers=[];db.invoices=[];go('projects');});
 await synced.getByText('Mobile offline record A',{exact:true}).click();
 // Two additional independent device profiles must recover the same remote bytes.
 const c=await profile('iPhone 13'),d=await profile('Pixel 7');
 for(const [client,id] of [[c,'a'],[d,'b']]){
  await signIn(client.page,id);
  await client.page.evaluate(()=>go('projects'));
  await client.page.getByText('Mobile offline record A',{exact:true}).click();
  await client.page.getByRole('button',{name:'Fotografije projekta',exact:true}).click();
  await client.page.locator('img[alt="mobile-offline.png"]').waitFor();
  assert.deepEqual(await client.page.evaluate(async()=>{
   const files=await window.zagPreviewPhotoList(selectedProjectId);
   if(files.length!==1)throw Error('Expected exactly one recovered attachment');
   return [...new Uint8Array(await files[0].blob.arrayBuffer())];
  }),[...png]);
 }
 assert.equal(objects.size,1);
 // Delete from a different approved profile while the original bytes remain in storage.
 const attachmentId=await synced.evaluate(async()=> (await window.zagPreviewPhotoList(selectedProjectId))[0].id);
 const confirmDelete=synced.waitForEvent('dialog').then(async prompt=>{assert.equal(prompt.type(),'confirm');await prompt.accept();});
 await Promise.all([confirmDelete,synced.evaluate(id=>window.zagPreviewPhotoRemove(id),attachmentId)]);
 await synced.evaluate(()=>window.zagPreviewFlush());
 await waitFor(()=>deletions.size===1);
 for(const [client,id] of [[c,'a'],[d,'b']]){
  await client.page.close();
  const reopened=await client.context.newPage();
  reopened.setDefaultTimeout(15000);
  await reopened.goto(frontend+'/');
  await signIn(reopened,id);
  await reopened.evaluate(()=>go('projects'));
  await reopened.getByText('Mobile offline record A',{exact:true}).click();
  await reopened.getByRole('button',{name:'Fotografije projekta',exact:true}).click();
  assert.equal(await reopened.evaluate(async()=> (await window.zagPreviewPhotoList(selectedProjectId)).length),0);
 }
 assert.equal(objects.size,1,'Deletion marker must prevent resurrection without deleting stored bytes');
 assert.equal(deletions.size,1);
 assert.equal(deletionWrites,1,'confirmed deletions must not be sent again by other devices');
 await c.context.close();
 await d.context.close();
 // A concurrent edit of the same field must remain visible for review.
 const projectId=state.data.projects.find(p=>p.name==='Mobile offline record A').id;
 async function relocate(page,value){
  await page.evaluate(id=>openProject(id),projectId);
  await page.getByRole('button',{name:'Uredi projekt',exact:true}).click();
  const location=page.locator('#editor [name=objectLocation]');
  await location.fill(value);
  await page.locator('#editor [name=notes]').fill(value+' notes');
  if(value.startsWith('Online'))await page.locator('#editor [name=deadline]').fill('2027-01-18');
  await page.getByRole('button',{name:'Shrani',exact:true}).tap();
  await page.locator('#overlay').waitFor({state:'detached'});
  await page.evaluate(()=>window.zagPreviewFlush());
 }
 // File inputs must not widen the page beyond the physical viewport.
 assert.equal(await synced.evaluate(()=>document.documentElement.scrollWidth),await synced.evaluate(()=>document.documentElement.clientWidth));
 await a.context.setOffline(true);
 await relocate(recovered,'Offline mobile field');
 await relocate(synced,'Online mobile field');
 await waitFor(()=>state.data.projects.find(p=>p.id===projectId)?.objectLocation==='Online mobile field');
 await a.context.setOffline(false);
 await recovered.getByRole('button',{name:'Preglej konfliktne spremembe',exact:true}).tap();
 await recovered.getByRole('heading',{name:'Pregled konfliktnih sprememb'}).waitFor();
 await recovered.close();
 await a.context.setOffline(true);
 const isolated=await a.context.newPage();
 isolated.setDefaultTimeout(15000);
 await isolated.goto(frontend+'/');
 await signIn(isolated,'a',{offline:true});
 assert.equal(await isolated.locator('#app').evaluate(el=>el.inert),true);
 await isolated.getByRole('button',{name:'Preglej konfliktne spremembe',exact:true}).tap();
 const conflict=isolated.locator('dialog[open]').filter({has:isolated.getByRole('heading',{name:'Pregled konfliktnih sprememb'})});
 await conflict.waitFor();
 assert.equal((await conflict.locator('pre').allTextContents()).some(v=>v.includes('Offline mobile field')),true);
 assert.equal(state.data.projects.find(p=>p.id===projectId).objectLocation,'Online mobile field');
 await conflict.getByRole('button',{name:'Predogled mojih sprememb'}).tap();
 const notesChoice=conflict.getByRole('combobox',{name:/Opombe/});
 const applyMerge=conflict.getByRole('button',{name:'Potrdi združene podatke'});
 const locationChoice=conflict.getByRole('combobox',{name:/Lokacija objekta/});
 assert.equal(await locationChoice.inputValue(),'');
 assert.equal(await notesChoice.inputValue(),'');
 await notesChoice.selectOption('theirs');
 assert.equal(await applyMerge.isDisabled(),true);
 await locationChoice.selectOption('mine');
 assert.equal(await applyMerge.isEnabled(),true);
 await locationChoice.selectOption('');
 assert.equal(await applyMerge.isDisabled(),true);
 await locationChoice.selectOption('mine');
 const preview=JSON.parse(await conflict.locator('pre').last().textContent());
 const combined=preview.projects.find(p=>p.id===projectId);
 assert.equal(combined.notes,'Online mobile field notes');
 assert.equal(combined.objectLocation,'Offline mobile field');
 assert.equal(combined.deadline,'2027-01-18');
 assert.equal(state.data.projects.find(p=>p.id===projectId).objectLocation,'Online mobile field');
 const confirmation=isolated.waitForEvent('dialog').then(async prompt=>{
  const result={type:prompt.type(),message:prompt.message()};
  await prompt.accept();
  return result;
 });
 await conflict.getByRole('button',{name:'Potrdi združene podatke'}).tap();
 assert.match((await confirmation).message,/^Potrdi prikazane podatke\?/);
 assert.equal((await confirmation).type,'confirm');
 await conflict.waitFor({state:'hidden'});
 await isolated.evaluate(()=>window.zagPreviewFlush());
 assert.equal(await isolated.locator('#app').evaluate(el=>el.inert),false);
 assert.equal(state.data.projects.find(p=>p.id===projectId).objectLocation,'Online mobile field');
 await isolated.close();
 await a.context.setOffline(false);
 const resumed=await a.context.newPage();
 await resumed.goto(frontend+'/');
 await signIn(resumed,'a');
 await waitFor(()=>state.data.projects.find(p=>p.id===projectId)?.objectLocation==='Offline mobile field');
 assert.equal(state.data.projects.find(p=>p.id===projectId).notes,'Online mobile field notes');
 assert.equal(state.data.projects.find(p=>p.id===projectId).deadline,'2027-01-18');
 assert.equal(state.data.projects.length,2);
 assert.equal(objects.size,1);
 const fresh=await profile('iPhone 13');
 await signIn(fresh.page,'b');
 const matching=await fresh.page.evaluate(id=>db.projects.filter(p=>p.id===id),projectId);
 assert.equal(matching.length,1);
 assert.equal(matching[0].objectLocation,'Offline mobile field');
 assert.equal(matching[0].notes,'Online mobile field notes');
 assert.equal(matching[0].deadline,'2027-01-18');
 await fresh.context.close();
 // Native local notification requests are captured in memory only.
 const phone=await profile('Pixel 7');
 await phone.context.addInitScript(()=>{
  const pending=new Map([[17,{id:17}],[1400000011,{id:1400000011}]]);
  window.probe={pending,requests:0,reads:0};
  let display='prompt';
  window.Capacitor={isNativePlatform:()=>true,isPluginAvailable:key=>key==='LocalNotifications',
   Plugins:{LocalNotifications:{
    async addListener(){return {remove:async()=>{}};},
    async checkPermissions(){return {display};},
    async requestPermissions(){probe.requests++;display='granted';return {display};},
    async getPending(){probe.reads++;return {notifications:[...pending.values()]};},
    async cancel({notifications}){for(const n of notifications)pending.delete(n.id);},
    async schedule({notifications}){for(const n of notifications)pending.set(n.id,n);}
   }}};
 });
 const mobile=phone.page;
 await mobile.reload();
 await signIn(mobile,'pending',{denied:true});
 assert.equal(await mobile.evaluate(()=>probe.reads),0);
 await mobile.reload();
 await signIn(mobile,'a');
 const reminders=mobile.locator('#mobile-reminders');
 await reminders.locator('summary').click();
 assert.deepEqual(await mobile.evaluate(()=>[probe.requests,...probe.pending.keys()]),[0,17]);
 await reminders.locator('[name=project]').uncheck();
 await reminders.locator('[name=deadline]').uncheck();
 await reminders.getByRole('button',{name:'Vključi opomnike'}).click();
 await reminders.getByRole('button',{name:'Shrani nastavitve'}).waitFor();
 assert.equal(await mobile.evaluate(()=>probe.requests),1);
 await mobile.evaluate(()=>window.zagPreviewFlush());
 const baseline=await mobile.evaluate(()=>[...probe.pending.keys()].sort());
 await mobile.evaluate(async()=>{
  const {localClock}=await import('./offline-notification-rules.mjs');
  db.calendarTasks.push({id:'local_test',date:localClock(new Date(Date.now()+4*86400000)).date,title:'Private fixture title'});
  await window.zagPreviewSave(db);
  await window.zagPreviewFlush();
 });
 await mobile.waitForFunction(n=>probe.pending.size===n+1,baseline.length);
 assert.ok(!await mobile.evaluate(()=>JSON.stringify([...probe.pending.values()]).includes('Private fixture')));
 await waitFor(()=>state.data.calendarTasks.some(t=>t.id==='local_test'));
 await phone.context.setOffline(true);
 await mobile.reload();
 await signIn(mobile,'a',{offline:true});
 await mobile.getByRole('button',{name:'Več',exact:true}).click();
 await mobile.locator('#mobile-more').getByRole('button',{name:'Zakleni',exact:true}).waitFor();
 await mobile.locator('#mobile-more').getByRole('button',{name:'Zapri',exact:true}).click();
 await reminders.locator('summary').click();
 await reminders.getByRole('button',{name:'Shrani nastavitve'}).waitFor();
 // Simulated OS permission starts at prompt after reload. Only the user may request it again.
 assert.equal(await mobile.evaluate(()=>probe.requests),0);
 await reminders.getByRole('button',{name:'Shrani nastavitve'}).click();
 await mobile.waitForFunction(n=>probe.pending.size===n+1,baseline.length);
 await mobile.evaluate(async()=>{
  db.calendarTasks=db.calendarTasks.filter(t=>t.id!=='local_test');
  await window.zagPreviewSave(db);
  await window.zagPreviewFlush();
 });
 assert.deepEqual(await mobile.evaluate(()=>[...probe.pending.keys()].sort()),baseline);
 await phone.context.setOffline(false);
 await mobile.reload();
 await signIn(mobile,'a');
 await waitFor(()=>!state.data.calendarTasks.some(t=>t.id==='local_test'));
 await reminders.locator('summary').click();
 assert.equal(await reminders.locator('[name=project]').isChecked(),false);
 await reminders.getByRole('button',{name:'Shrani nastavitve'}).click();
 await mobile.evaluate(async()=>{
  await window.zagPreviewFlush();
  probe.pending.set(1400000022,{id:1400000022});
 });
 const cleared=mobile.waitForEvent('console',{predicate:m=>m.text()==='test-schedule-cleared'});
 await mobile.evaluate(()=>{
  const original=probe.pending.delete.bind(probe.pending);
  probe.pending.delete=id=>{if(id===1400000022)console.log('test-schedule-cleared');return original(id);};
 });
 await mobile.getByRole('button',{name:'Več',exact:true}).click();
 await mobile.locator('#mobile-more').getByRole('button',{name:'Odjavi se',exact:true}).click();
 await cleared;
 await mobile.locator('dialog[open] [name=email]').waitFor();
 await signIn(mobile,'b');
 await reminders.locator('summary').click();
 await reminders.getByRole('button',{name:'Vključi opomnike'}).waitFor();
 assert.deepEqual(await mobile.evaluate(()=>[probe.requests,...probe.pending.keys()]),[0,17]);
 assert.equal(await reminders.locator('[name=project]').isChecked(),true);
 const sharedB=await openDraft(mobile);
 await sharedB.locator('textarea').fill('Only B can see this');
 await mobile.evaluate(()=>go('home'));
 mobile.once('dialog',dialog=>dialog.accept());
 await mobile.getByRole('button',{name:'Več',exact:true}).click();
 await mobile.locator('#mobile-more').getByRole('button',{name:'Zamenjaj račun'}).click();
 const picker=mobile.getByLabel('Profil na napravi');
 await picker.waitFor();
 assert.deepEqual(await picker.locator('option').evaluateAll(nodes=>nodes.map(node=>node.value)),['',users.b.email]);
 await signIn(mobile,'a');
 const sharedA=await openDraft(mobile);
 assert.equal(await sharedA.locator('textarea').inputValue(),'');
 await mobile.evaluate(()=>go('home'));
 await mobile.getByRole('button',{name:'Več',exact:true}).click();
 await mobile.locator('#mobile-more').getByRole('button',{name:'Zamenjaj račun'}).click();
 await picker.waitFor();
 assert.deepEqual(await picker.locator('option').evaluateAll(nodes=>nodes.map(node=>node.value)),['',users.a.email,users.b.email].sort());
 await picker.selectOption(users.b.email);
 assert.equal(await mobile.locator('dialog[open] [name=email]').inputValue(),users.b.email);
 await signIn(mobile,'b');
 const returned=await openDraft(mobile);
 assert.equal(await returned.locator('textarea').inputValue(),'Only B can see this');
 await phone.context.close();
 assert.deepEqual(errors,[]);
 assert.deepEqual(external,[]);
});

test('draft flush retries a failed write and preserves newer edits during persistence',async()=>{
 const {openMailDraft}=await import('./mobile-mail-draft.mjs');
 let payload='first',fail=true,release,committed;
 const session={
  configureAttachments(){return {};},
  async restore(){return null;},
  async persist(data){
   if(fail)throw Error('quota');
   if(data.payload==='first')await new Promise(resolve=>{release=resolve;});
   committed=data.payload;
  }
 };
 const draft=await openMailDraft(session,{capture:()=>({files:[],data:{payload}}),status(){}});
 draft.changed();
 await assert.rejects(draft.flush(),/quota/);
 assert.equal(draft.dirty,true);
 fail=false;
 const saving=draft.flush();
 await new Promise(resolve=>setImmediate(resolve));
 payload='newer';
 draft.changed();
 release();
 await saving;
 assert.equal(committed,'newer');
 assert.equal(draft.dirty,false);
 await draft.flush();
});
