const { _electron }=require('playwright');
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const assert=require('node:assert/strict');
(async()=>{
 const profile=await fs.mkdtemp(path.join(os.tmpdir(),'kamen-cloud-'));
 let app;
 try{
  app=await _electron.launch({args:['.','--cloud-preview','--user-data-dir='+profile],cwd:__dirname});
  const page=await app.firstWindow();
  await page.locator('#login').waitFor({timeout:15000});
  await page.waitForFunction(()=>typeof window.supabase?.createClient==='function');
  assert.equal(await page.locator('#refresh').isDisabled(),true);
  const result=await page.evaluate(async()=>{
   const client=window.supabase.createClient('https://hxvwahlwcyztwzomfupy.supabase.co','sb_publishable_1ce2zfNQrTHfb4ag7dTLlw_nTcCLxJr',{auth:{persistSession:false,autoRefreshToken:false}});
   const {data,error,status}=await client.from('business_data').select('id').eq('id','zagorc');
   return {status,denied:!!error||Array.isArray(data)&&data.length===0};
  });
  assert.ok([200,401,403].includes(result.status),'API must respond with expected authorization status');
  assert.ok(result.denied,'Anonymous access must not reveal business records');
  console.log('Cloud screen loaded; real API reachable; anonymous business access denied',result.status);
  await app.close();app=null;
  app=await _electron.launch({args:['.','--cloud-write-test','--user-data-dir='+profile],cwd:__dirname});
  const writePage=await app.firstWindow();
  const add=writePage.getByRole('button',{name:'Dodaj testni projekt'});
  await add.waitFor({timeout:15000});
  assert.equal(await add.isDisabled(),true);
  assert.equal(await writePage.locator('#login').isVisible(),true);
  assert.equal(new URL(writePage.url()).searchParams.get('workspace'),'windows-test');
  const denied=await writePage.evaluate(async()=>{
   const client=window.supabase.createClient('https://hxvwahlwcyztwzomfupy.supabase.co','sb_publishable_1ce2zfNQrTHfb4ag7dTLlw_nTcCLxJr',{auth:{persistSession:false,autoRefreshToken:false}});
   const {data,status}=await client.from('business_data').select('id').eq('id','windows-test');
   return status===401||status===403||(status===200&&Array.isArray(data)&&data.length===0);
  });
  assert.equal(denied,true);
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
  app=await _electron.launch({args:['.','--business-cloud-test','--user-data-dir='+profile],cwd:__dirname});
  const business=await app.firstWindow();
  await business.getByRole('heading',{name:'TEST – povezava s Supabase'}).waitFor({timeout:15000});
  assert.equal(await business.locator('dialog').evaluate(el=>el.open),true);
  assert.equal(await business.locator('dialog input[name=email]').isVisible(),true);
  assert.equal(await business.locator('dialog input[name=vault]').getAttribute('minlength'),'12');
  assert.equal(await business.evaluate(()=>typeof window.zagPreviewSave),'undefined');
  assert.equal(new URL(business.url()).pathname,'/connected-test.html');
  console.log('Connected business entry loaded with locked login gate');
 }finally{if(app)await app.close();await fs.rm(profile,{recursive:true,force:true}).catch(()=>{});}
})().catch(e=>{console.error(e);process.exitCode=1;});
