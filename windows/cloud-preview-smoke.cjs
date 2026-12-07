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
  assert.ok(result.status>=200&&result.status<500,'API must respond');
  assert.ok(result.denied,'Anonymous access must not reveal business records');
  console.log('Cloud screen loaded; real API reachable; anonymous business access denied',result.status);
 }finally{if(app)await app.close();await fs.rm(profile,{recursive:true,force:true}).catch(()=>{});}
})().catch(e=>{console.error(e);process.exitCode=1;});
