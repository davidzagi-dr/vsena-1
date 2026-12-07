const {launch:launchElectron}=require('./smoke-launch.cjs');
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const assert=require('node:assert/strict');
const fixtureOnly=process.argv.includes('--fixture-only');
async function isolateNetwork(page){
 if(!fixtureOnly)return;
 await page.context().route('https://hxvwahlwcyztwzomfupy.supabase.co/**',route=>route.fulfill({
  status:403,contentType:'application/json',headers:{'Access-Control-Allow-Origin':'*'},body:JSON.stringify({message:'Izoliran preizkus'})
 }));
}
(async()=>{
 const profile=await fs.mkdtemp(path.join(os.tmpdir(),'kamen-cloud-'));
 let app;
 try{
  app=await launchElectron({args:['.','--cloud-preview','--user-data-dir='+profile],cwd:__dirname});
  const page=await app.firstWindow();await isolateNetwork(page);
  await page.locator('#login').waitFor({timeout:15000});
  await page.waitForFunction(()=>typeof window.supabase?.createClient==='function');
  assert.equal(await page.locator('#refresh').isDisabled(),true);
  const result=await page.evaluate(async()=>{
   const client=window.supabase.createClient('https://hxvwahlwcyztwzomfupy.supabase.co','sb_publishable_1ce2zfNQrTHfb4ag7dTLlw_nTcCLxJr',{auth:{persistSession:false,autoRefreshToken:false}});
   const {data,error,status}=await client.from('business_data').select('id').eq('id','windows-test');
   return {status,denied:!!error||Array.isArray(data)&&data.length===0};
  });
  assert.ok([200,401,403].includes(result.status),'API must respond with expected authorization status');
  assert.ok(result.denied,'Anonymous access must not reveal business records');
  console.log(fixtureOnly?'Cloud screen handled fixture denial':'Cloud screen received real API authorization result',result.status);
  await app.close();app=null;
  app=await launchElectron({args:['.','--cloud-write-test','--user-data-dir='+profile],cwd:__dirname});
  const writePage=await app.firstWindow();await isolateNetwork(writePage);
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
   let remote={data:{projects:[],clients:[],offers:[],invoices:[],calendarTasks:[],shoppingList:[],expenses:[]},revision:0};
   window.testRemote=()=>structuredClone(remote);
   window.supabase.createClient=()=>({auth:{async signInWithPassword(){return {data:{user:{id:'mock-user'}}};},async getUser(){return {data:{user:{id:'mock-user'}}};},async signOut(){}},from(table){return {select(){return this;},eq(key,id){if(id!==(table==='app_users'?'mock-user':'windows-test'))throw Error('Unexpected workspace');return this;},async maybeSingle(){return {data:{user_id:'mock-user'}};},async single(){return {data:structuredClone(remote)};}};},async rpc(name,args){if(name!=='save_business_data'||args.p_id!=='windows-test'||args.p_revision!==remote.revision)throw Error('Unexpected write');remote={data:structuredClone(args.p_data),revision:remote.revision+1};return {data:remote.revision};}});
  });
  await business.locator('dialog input[name=email]').fill('mock@example.invalid');
  await business.locator('dialog input[name=loginPassword]').fill('mock-only-password');
  await business.locator('dialog input[name=vault]').fill('mock-vault-password-123');
  await business.getByRole('button',{name:'Prijava',exact:true}).click();
  await business.waitForFunction(()=>typeof window.zagPreviewSave==='function');
  assert.equal(await business.locator('dialog').evaluate(el=>el.open),false);
  await business.evaluate(async()=>{const data=window.testRemote().data;data.projects.push({id:'mock-project',name:'TEST'});await window.zagPreviewSave(data);});
  await business.waitForFunction(()=>window.testRemote().data.projects.some(p=>p.id==='mock-project'));
  await business.evaluate(async()=>{const data=window.testRemote().data;data.invoices.push({id:'mock-invoice',number:'',status:'Osnutek',items:[],amount:0});await window.zagPreviewSave(data);await window.zagIssueInvoice('mock-invoice');});
  await business.waitForFunction(()=>/^001-[0-9]{2}$/.test(window.testRemote().data.invoices.find(x=>x.id==='mock-invoice')?.number||''));
  console.log('Connected invoice issue hook assigned number in mocked isolated cloud');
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
  assert.equal(await offline.evaluate(()=>db.projects.some(p=>p.id==='mock-project')),true);
  await offline.evaluate(async()=>{const next=structuredClone(db);next.projects.push({id:'offline-project',name:'Offline'});await window.zagPreviewSave(next);await window.zagPreviewFlush();});
  console.log('Cold offline unlock restored encrypted project data and saved local edits');
  const remoteBefore=await offline.evaluate(()=>structuredClone(db));
  // Restore the mock cloud baseline, excluding the locally queued project.
  remoteBefore.projects=remoteBefore.projects.filter(p=>p.id!=='offline-project');
  await app.close();app=null;
  app=await launchElectron({args:['.','--business-cloud-test','--user-data-dir='+profile],cwd:__dirname});
  const resumed=await app.firstWindow();await isolateNetwork(resumed);
  await resumed.getByRole('button',{name:'Prijava',exact:true}).waitFor();
  await resumed.evaluate(data=>{
   let remote={data,revision:3};
   window.testRemote=()=>structuredClone(remote);
   window.supabase.createClient=()=>({auth:{async signInWithPassword(){return {data:{user:{id:'mock-user'}}};},async getUser(){return {data:{user:{id:'mock-user'}}};},async signOut(){}},from(table){return {select(){return this;},eq(key,id){if(id!==(table==='app_users'?'mock-user':'windows-test'))throw Error('Unexpected workspace');return this;},async maybeSingle(){return {data:{user_id:'mock-user'}};},async single(){return {data:structuredClone(remote)};}};},async rpc(name,args){if(name!=='save_business_data'||args.p_id!=='windows-test'||args.p_revision!==remote.revision)throw Error('Unexpected write');remote={data:structuredClone(args.p_data),revision:remote.revision+1};return {data:remote.revision};}});
  },remoteBefore);
  await resumed.locator('dialog input[name=email]').fill('mock@example.invalid');
  await resumed.locator('dialog input[name=loginPassword]').fill('mock-only-password');
  await resumed.locator('dialog input[name=vault]').fill('mock-vault-password-123');
  await resumed.getByRole('button',{name:'Prijava',exact:true}).click();
  await resumed.waitForFunction(()=>window.testRemote().data.projects.some(p=>p.id==='offline-project'));
  console.log('Offline project synchronized after reauthentication');


 }finally{if(app)await app.close();await fs.rm(profile,{recursive:true,force:true}).catch(()=>{});}
})().catch(e=>{console.error(e);process.exitCode=1;});
