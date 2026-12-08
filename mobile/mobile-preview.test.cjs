const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const {createServer}=require('node:http');
const {once}=require('node:events');
const path=require('node:path');
const {test}=require('node:test');
const {build}=require('./build-preview.cjs');
const {chromium,webkit,devices}=require('playwright');

const www=path.join(__dirname,'www');
const img=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a0ioAAAAASUVORK5CYII=','base64');
const headers={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8',
 '.css':'text/css','.svg':'image/svg+xml','.jpg':'image/jpeg','.webmanifest':'application/manifest+json'};
async function listen(){
 const server=createServer(async(req,res)=>{
  try{
   const url=new URL(req.url,'http://127.0.0.1');
   const relative=url.pathname==='/'?'index.html':decodeURIComponent(url.pathname.slice(1));
   const file=path.resolve(www,relative);
   if(!file.startsWith(www+path.sep))throw Error('Invalid fixture path');
   const content=await fs.readFile(file);
   res.writeHead(200,{'content-type':headers[path.extname(file)]||'application/octet-stream'}).end(content);
  }catch{res.writeHead(404).end();}
 });
 server.listen(0,'127.0.0.1');
 await once(server,'listening');
 return {server,origin:'http://127.0.0.1:'+server.address().port};
}
test('emulated mobile screen stays usable and saves through the real encrypted browser store after offline reload',async t=>{
 await build();
 const {server,origin}=await listen();
 t.after(()=>new Promise(resolve=>{server.close(resolve);server.closeAllConnections();}));
 for(const [name,type,options] of [
  ['Pixel 7',chromium,process.env.KAMENZAGI_CHROMIUM_PATH?{executablePath:process.env.KAMENZAGI_CHROMIUM_PATH}:{}],
  ['iPhone 13',process.env.KAMENZAGI_WEBKIT==='1'?webkit:chromium,process.env.KAMENZAGI_WEBKIT==='1'?{}:process.env.KAMENZAGI_CHROMIUM_PATH?{executablePath:process.env.KAMENZAGI_CHROMIUM_PATH}:{}],
 ])await t.test(name,async()=>{
  const browser=await type.launch(options);
  try{
   const context=await browser.newContext(devices[name]);
   const page=await context.newPage();
   page.setDefaultTimeout(15000);
   const external=[];
   await context.route('**/*',route=>{
    if(route.request().url().startsWith(origin+'/'))return route.continue();
    external.push(route.request().url());return route.abort();
   });
   await page.goto(origin+'/');
   await page.waitForFunction(()=>document.documentElement.dataset.mobileOffline==='ready'||document.documentElement.dataset.mobileOffline==='unsupported');
   assert.equal(await page.locator('html').getAttribute('data-mobile-offline'),'ready','WebCrypto, IndexedDB, Web Locks and SW are required');
   await page.waitForFunction(()=>!!navigator.serviceWorker.controller);
   const unlock=async()=>{
    const gate=page.locator('dialog[open]');
    await gate.locator('input[type=password]').fill('synthetic-mobile-vault');
    await gate.getByRole('button',{name:'Odkleni',exact:true}).click();
    await gate.waitFor({state:'hidden'});
   };
   await unlock();
   await context.setOffline(true);
   await page.reload();
   await unlock();
   const title='Mobilni testni projekt';
   await page.getByRole('button',{name:'Nov projekt',exact:false}).first().click();
   await page.locator('#editor [name=name]').fill(title);
   await page.locator('#editor [name=clientName]').fill('Testna mobilna stranka');
   await page.getByRole('button',{name:'Shrani projekt',exact:true}).click();
   await page.getByRole('heading',{name:title,level:2,exact:true}).waitFor();
   await page.getByRole('button',{name:'Fotografije projekta',exact:true}).click();
   await page.getByLabel('Dodaj slike ali datoteke',{exact:true}).setInputFiles({name:'mobilni-test.png',mimeType:'image/png',buffer:img});
   await page.locator('img[alt="mobilni-test.png"]').waitFor();
   await page.evaluate(()=>window.zagPreviewFlush());
   await page.reload();
   await unlock();
   await page.evaluate(()=>go('projects'));
   await page.getByText(title,{exact:true}).click();
   await page.getByRole('button',{name:'Fotografije projekta',exact:true}).click();
   await page.locator('img[alt="mobilni-test.png"]').waitFor();
   const actual=await page.evaluate(async()=>{
    const files=await window.zagPreviewPhotoList(selectedProjectId);
    return [...new Uint8Array(await files[0].blob.arrayBuffer())];
   });
   assert.deepEqual(actual,[...img]);
   assert.deepEqual(await page.evaluate(()=>Object.keys(localStorage)),[]);
   assert.equal(await page.evaluate(()=>typeof window.zagPreviewCloudRead),'undefined');
   assert.deepEqual(external,[]);
  }finally{await browser.close();}
 });
});
