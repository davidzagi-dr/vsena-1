const { _electron }=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
(async()=>{
 const profile=fs.mkdtempSync(path.join(os.tmpdir(),'zag-smoke-'));
 let app;
 const deadline=setTimeout(()=>{console.error('Smoke exceeded 120 seconds');try{app?.process().kill();}finally{process.exit(1);}},120000);
 async function launch(){app=await _electron.launch({args:['.', '--business-preview','--user-data-dir='+profile]});const page=await app.firstWindow();page.setDefaultTimeout(15000);page.on('response',r=>{if(r.status()>=400)console.error('HTTP',r.status(),r.url());});page.on('dialog',async d=>{console.error('Unexpected dialog:',d.message());await d.dismiss();});page.on('pageerror',e=>console.error('Renderer:',e.message));page.on('console',m=>{if(m.type()==='error')console.error('Console:',m.text());});console.log('Preview URL:',page.url());console.log('Waiting for unlock');await page.locator('dialog input[type=password]').fill('synthetic-password-123');await page.locator('dialog button').click();await page.waitForFunction(()=>typeof window.zagPreviewPhotoSave==='function'&&!document.querySelector('dialog[open]'),null,{timeout:15000}).catch(async e=>{console.error('Unlock status:',await page.locator('dialog [role=status]').textContent().catch(()=>''));throw e;});console.log('Unlocked');return page;}
 try{
 let page=await launch();
 console.log('Creating project through UI');
 await page.getByRole('button',{name:'Nov projekt',exact:false}).first().click();
 await page.locator('#editor [name=name]').fill('Synthetic UI project');
 await page.locator('#editor [name=clientName]').fill('Synthetic UI client');
 await page.locator('#editor [name=objectLocation]').fill('Test location');
 await page.locator('#editor [name=status]').selectOption('V izdelavi');
 await page.getByRole('button',{name:'Shrani projekt',exact:true}).click();
 await page.getByRole('heading',{name:'Synthetic UI project',exact:true,level:2}).waitFor();
 const projectId=await page.evaluate(()=>db.projects.find(x=>x.name==='Synthetic UI project').id);
 const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a0ioAAAAASUVORK5CYII=','base64');
 await page.getByRole('button',{name:'Fotografije projekta',exact:true}).click();
 await page.getByLabel('Dodaj slike ali datoteke',{exact:true}).setInputFiles({name:'ui-photo.png',mimeType:'image/png',buffer:png});
 await page.locator('.project-attachment-list img[alt="ui-photo.png"]').waitFor();
 await page.evaluate(()=>window.zagPreviewFlush());
 assert.equal(await page.evaluate(async id=>(await window.zagPreviewPhotoList(id)).length,projectId),1);
 await page.getByRole('button',{name:'Osnovni podatki',exact:true}).click();
 console.log('PASS: photo uploaded through project UI');
 await page.getByRole('button',{name:'Naredi ponudbo',exact:false}).click();
 await page.getByRole('button',{name:'Naredi račun',exact:false}).click();
 await page.evaluate(()=>window.zagPreviewFlush());
 const ids=await page.evaluate(()=>{const p=db.projects.find(x=>x.name==='Synthetic UI project');const c=db.clients.find(x=>x.id===p.client);const o=db.offers.find(x=>x.sourceProjectId===p.id);const i=db.invoices.find(x=>x.sourceOfferId===o.id);return {p:p.id,c:c.id,o:o.id,i:i.id,client:c.name,number:i.number};});
 assert.equal(ids.client,'Synthetic UI client');assert.equal(ids.number,'');
 console.log('UI project, client, offer and invoice draft created');
 console.log('Saving snapshot and photo');await page.evaluate(async()=>{db.previewSmoke='synthetic';await window.zagPreviewSave(db);await window.zagPreviewPhotoSave('smoke-project',[new File(['test-photo'],'test.png',{type:'image/png'})]);await window.zagPreviewFlush();});
 assert.equal(await page.evaluate(async()=> (await window.zagPreviewPhotoList('smoke-project')).length),1);
 console.log('Saved; restarting');await app.close();app=null;
 page=await launch();
 assert.equal(await page.evaluate(()=>db.previewSmoke),'synthetic');
 assert.equal(await page.evaluate(ids=>db.projects.some(x=>x.id===ids.p)&&db.clients.some(x=>x.id===ids.c)&&db.offers.some(x=>x.id===ids.o)&&db.invoices.some(x=>x.id===ids.i&&x.number===''),ids),true);
 console.log('PASS: UI-created business records survive restart');
 assert.equal(await page.evaluate(async id=>{const f=(await window.zagPreviewPhotoList(id))[0];return f.name==='ui-photo.png'&&f.blob.size>0;},projectId),true);
 console.log('PASS: UI-uploaded project photo survives restart');
 assert.equal(await page.evaluate(async()=> (await (await window.zagPreviewPhotoList('smoke-project'))[0].blob.text())),'test-photo');
 console.log('PASS: Electron unlock, encrypted snapshot and photo survive restart');
 }finally{if(app)await app.close();fs.rmSync(profile,{recursive:true,force:true});clearTimeout(deadline);}
})().catch(e=>{console.error(e);process.exitCode=1;});
