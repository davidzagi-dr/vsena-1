import {PNG} from 'pngjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {chromium} from 'playwright';
import {jsPDF} from '../windows/node_modules/jspdf/dist/jspdf.node.min.js';
import {reconstruct} from '../supabase/functions/drive-backup/restore-trial.ts';

test('restore on an empty encrypted device survives two offline browser restarts',async t=>{
 const root=await mkdtemp(join(tmpdir(),'zagorc-recovery-'));
 let context;
 t.after(async()=>{await context?.close();await rm(root,{recursive:true,force:true});});
 async function boot(){
  await context?.close();
  context=await chromium.launchPersistentContext(root,{executablePath:process.env.KAMENZAGI_CHROMIUM_PATH,
   headless:true,offline:true,serviceWorkers:'block',args:['--disable-dev-shm-usage']});
  await context.route('**/*',route=>{
   const url=new URL(route.request().url());
   if(url.origin!=='https://device.invalid')return route.abort();
   if(url.pathname==='/')return route.fulfill({contentType:'text/html',body:'<!doctype html><title>Preizkus</title>'});
   if(!/^\/offline-[a-z-]+\.mjs$/.test(url.pathname))return route.abort();
   return route.fulfill({contentType:'text/javascript',path:new URL('../windows'+url.pathname,import.meta.url).pathname});
  });
  const page=context.pages()[0];
  await page.goto('https://device.invalid/');
  assert.equal(await page.evaluate(async()=>{
   window.api=await import('./offline-recovery-profile.mjs');
   window.unlock=(pass='test-only-password',user='fixture')=>api.openRecoveryProfile(user,pass);
   return navigator.onLine;
  }),false);
  return page;
 }
 const photo='attachment-p/photo_0_612e706e67';
 const bytes={[photo]:PNG.sync.write({width:1,height:1,data:Buffer.from([100,110,120,255])})};
 for(const key of ['readable-clients','print-pdf-project-p','print-pdf-offers-o','print-pdf-invoices-i']){
  const pdf=new jsPDF();pdf.text('Fixture '+key,10,10);bytes[key]=Buffer.from(pdf.output('arraybuffer'));
 }
 const files=Object.entries(bytes).map(([key,b],i)=>({key,id:'synthetic-'+i,hash:createHash('sha256').update(b).digest('hex')}));
 const stamp='2026-12-21T02:00:00+01:00';
 const records=[['projects','p',{measurements:{sheet:{qty:2}}}],['clients','c',{name:'Fixture client'}],
  ['offers','o',{number:'0001-26'}],['invoices','i',{number:'001-26'}]].map(([kind,id,fields])=>({kind,id,payload:{id,...fields}}));
 const expected={clients:1,projects:1,offers:1,invoices:1,trash:0,attachments:[photo]};
 const data=reconstruct({files,records,stamp,expected});
 let page=await boot();
 await page.evaluate(({data,stamp,files,expected,content})=>{
  window.install=bad=>api.installRecoveryProfile('fixture','test-only-password',{data,stamp,expected,files:bad==="missing"?files.slice(1):files},async key=>
   new Blob([bad&&key==='print-pdf-invoices-i'?'broken':Uint8Array.from(atob(content[key]),c=>c.charCodeAt(0))],
    {type:key.startsWith('attachment-')?'image/png':'application/pdf'}));
 },{data,stamp,files,expected,content:Object.fromEntries(Object.entries(bytes).map(([k,b])=>[k,b.toString('base64')]))});
 await assert.rejects(page.evaluate(()=>install("missing")),/ni popoln/);
 await assert.rejects(page.evaluate(()=>install(true)),/ni popoln/);
 await assert.rejects(page.evaluate(()=>unlock()),/Ni obnovljenega/);
 assert.equal(await page.evaluate(()=>install(false)),5);
 await assert.rejects(page.evaluate(()=>install(false)),/ni prazen/);
 page=await boot();
 await assert.rejects(page.evaluate(()=>unlock('wrong-password')),/OperationError/);
 await assert.rejects(page.evaluate(()=>unlock(undefined,'other')),/Ni obnovljenega/);
 const restored=await page.evaluate(async photo=>{
  const profile=await unlock(),data=profile.data,files={};
  for(const key of profile.keys)files[key]=Array.from(new Uint8Array(await (await profile.file(key)).arrayBuffer()));
  const img=await createImageBitmap(await profile.file(photo));
  await profile.saveMeasurements('p',{sheet:{qty:7}});
  await profile.close();
  const live=await (await import('./offline-indexeddb.mjs')).openOfflineDatabase();
  const untouched=await live.getItem('kamenzagi:offline:v1:fixture');live.close();
  return {data,files,width:img.width,untouched};
 },photo);
 assert.deepEqual(restored.data,data);assert.equal(restored.width,1);assert.equal(restored.untouched,null);
 for(const [key,b] of Object.entries(bytes)){
  const file=Buffer.from(restored.files[key]);assert.deepEqual(file,b);
  if(key!==photo)assert.ok(execFileSync('pdftotext',['-','-'],{input:file,encoding:'utf8'}).includes('Fixture '+key));
 }
 page=await boot();
 assert.equal(await page.evaluate(async()=>{const p=await unlock();await p.close();return p.data.projects[0].measurements.sheet.qty;}),7);
});
