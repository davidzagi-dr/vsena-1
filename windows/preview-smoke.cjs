const { _electron }=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
(async()=>{
 const profile=fs.mkdtempSync(path.join(os.tmpdir(),'zag-smoke-'));
 let app;
 async function launch(){app=await _electron.launch({args:['.', '--business-preview','--user-data-dir='+profile]});const page=await app.firstWindow();page.on('pageerror',e=>console.error('Renderer:',e.message));page.on('console',m=>{if(m.type()==='error')console.error('Console:',m.text());});console.log('Preview URL:',page.url());await page.locator('dialog input[type=password]').fill('synthetic-password-123');await page.locator('dialog button').click();await page.waitForFunction(()=>typeof window.zagPreviewPhotoSave==='function'&&!document.querySelector('dialog[open]'));return page;}
 try{
 let page=await launch();
 await page.evaluate(async()=>{db.previewSmoke='synthetic';await window.zagPreviewSave(db);await window.zagPreviewPhotoSave('smoke-project',[new File(['test-photo'],'test.png',{type:'image/png'})]);await window.zagPreviewFlush();});
 assert.equal(await page.evaluate(async()=> (await window.zagPreviewPhotoList('smoke-project')).length),1);
 await app.close();app=null;
 page=await launch();
 assert.equal(await page.evaluate(()=>db.previewSmoke),'synthetic');
 assert.equal(await page.evaluate(async()=> (await (await window.zagPreviewPhotoList('smoke-project'))[0].blob.text())),'test-photo');
 console.log('PASS: Electron unlock, encrypted snapshot and photo survive restart');
 }finally{if(app)await app.close();fs.rmSync(profile,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exitCode=1;});
