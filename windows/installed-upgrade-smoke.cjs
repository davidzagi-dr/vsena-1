const assert=require('node:assert/strict');
const path=require('node:path');
const {_electron}=require('playwright');

const project='Fixture nesinhroniziran projekt';
const client='Fixture stranka';
const attachment='fixture-upgrade.png';
const contents=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a0ioAAAAASUVORK5CYII=','base64');
const password='synthetic-installed-upgrade-vault';
async function run(mode,executablePath,profile,version){
 assert.ok(['seed','verify'].includes(mode)&&path.isAbsolute(executablePath)&&path.isAbsolute(profile)&&version);
 assert.match(path.basename(profile),/^kamenzagi-upgrade-[a-zA-Z0-9-]+$/);
 let app;
 try{
  const desktop=process.platform==='linux'&&!process.env.DISPLAY?['--ozone-platform=headless','--disable-gpu']:[];
  app=await _electron.launch({executablePath,args:[...desktop,'--business-preview','--user-data-dir='+profile]});
  const page=await app.firstWindow();
  page.setDefaultTimeout(20000);
  const externalRequests=[];
  await page.context().route(/^https?:\/\//,route=>{externalRequests.push(route.request().url());return route.abort();});
  assert.equal(await app.evaluate(({app})=>app.getVersion()),version);
  await page.waitForURL('kamenzagi-dev://local/index.html');
  const gate=page.locator('dialog[open]');
  await gate.getByRole('button',{name:'Odkleni',exact:true}).waitFor();
  const cdp=await app.context().newCDPSession(page);
  await cdp.send('Network.enable');
  const disconnect=async()=>{
   await cdp.send('Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:-1,uploadThroughput:-1});
   await page.waitForFunction(()=>!navigator.onLine);
  };
  if(mode==='verify')await disconnect();
  await gate.locator('input[type=password]').fill(password);
  await gate.getByRole('button',{name:'Odkleni',exact:true}).click();
  await gate.waitFor({state:'hidden'});
  if(mode==='seed'){
   await disconnect();
   await page.getByRole('button',{name:'Nov projekt',exact:false}).first().click();
   await page.locator('#editor [name=name]').fill(project);
   await page.locator('#editor [name=clientName]').fill(client);
   await page.getByRole('button',{name:'Shrani projekt',exact:true}).click();
   await page.getByRole('heading',{name:project,exact:true,level:2}).waitFor();
   await page.getByRole('button',{name:'Fotografije projekta',exact:true}).click();
   await page.getByLabel('Dodaj slike ali datoteke',{exact:true}).setInputFiles({name:attachment,mimeType:'image/png',buffer:contents});
   await page.locator('.project-attachment-list img[alt="'+attachment+'"]').waitFor();
   await page.evaluate(()=>window.zagPreviewFlush());
   const server=await page.evaluate(()=>window.zagPreviewCloudRead());
   assert.equal(server.data.projects.some(p=>p.name===project),false,'The preview must remain unsynchronized before installing');
  }else{
   await page.locator('#nav button[onclick="go(\'projects\')"]').click();
   await page.getByText(project,{exact:true}).click();
   assert.equal(await page.getByRole('heading',{name:project,exact:true,level:2}).count(),1);
   await page.getByText(client,{exact:true}).first().waitFor();
   // Regression: reinstall must not duplicate the offline project or its attachment.
   const counts=await page.evaluate(async({project,attachment})=>{
    const projects=db.projects.filter(p=>p.name===project);
    const photos=projects.length===1?await window.zagPreviewPhotoList(projects[0].id):[];
    return {projects:projects.length,attachments:photos.filter(p=>p.name===attachment).length};
   },{project,attachment});
   assert.deepEqual(counts,{projects:1,attachments:1});
   // The simulated cloud is recreated from the restored local snapshot on each launch.
   // Its contents cannot prove a network upload; verify offline state and isolation instead.
   assert.equal(await page.evaluate(()=>navigator.onLine),false,'Installed verification must remain offline');
   assert.equal(await page.evaluate(()=>location.protocol),'kamenzagi-dev:');
   await page.getByRole('button',{name:'Fotografije projekta',exact:true}).click();
   await page.locator('.project-attachment-list img[alt="'+attachment+'"]').waitFor();
   const bytes=await page.evaluate(async({project,attachment})=>{
    const p=db.projects.find(x=>x.name===project);
    const file=(await window.zagPreviewPhotoList(p.id)).find(x=>x.name===attachment);
    return file?[...new Uint8Array(await file.blob.arrayBuffer())]:null;
   },{project,attachment});
   assert.deepEqual(bytes,[...contents]);
  }
  assert.deepEqual(externalRequests,[],'Isolated installer must not attempt external HTTP requests');
  await app.close();app=null;
  console.log('PASS:',mode,version,'encrypted project and attachment in isolated installed profile');
 }finally{if(app)await app.close();}
}
run(...process.argv.slice(2)).catch(error=>{console.error(error);process.exitCode=1;});
