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
 console.log('Saving snapshot and photo');await page.evaluate(async()=>{db.previewSmoke='synthetic';await window.zagPreviewSave(db);await window.zagPreviewPhotoSave('smoke-project',[new File(['test-photo'],'test.png',{type:'image/png'})]);await window.zagPreviewFlush();});
 assert.equal(await page.evaluate(async()=> (await window.zagPreviewPhotoList('smoke-project')).length),1);
 console.log('Saved; restarting');await app.close();app=null;
 page=await launch();
 assert.equal(await page.evaluate(()=>db.previewSmoke),'synthetic');
 assert.equal(await page.evaluate(async()=> (await (await window.zagPreviewPhotoList('smoke-project'))[0].blob.text())),'test-photo');
 console.log('PASS: Electron unlock, encrypted snapshot and photo survive restart');
 }finally{if(app)await app.close();fs.rmSync(profile,{recursive:true,force:true});clearTimeout(deadline);}
})().catch(e=>{console.error(e);process.exitCode=1;});
