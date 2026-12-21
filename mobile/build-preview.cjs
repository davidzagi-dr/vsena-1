const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const {createHash}=require('node:crypto');
const path=require('node:path');
const os=require('node:os');
const {prepare}=require('../windows/prepare-business-preview.cjs');
const root=path.resolve(__dirname,'..');
const defaultOutput=path.join(__dirname,'www');
const integrationOutput=path.join(__dirname,'www-integration');
const nativeGoogleOutput=path.join(__dirname,'www-native-google');
const noBackend=input=>input
 .replaceAll('https://hxvwahlwcyztwzomfupy.supabase.co','https://network-disabled.invalid')
 .replaceAll('sb_publishable_1ce2zfNQrTHfb4ag7dTLlw_nTcCLxJr','sb_publishable_mobile_preview_disabled');
async function allFiles(dir){
 const found=[];
 for(const entry of await fs.readdir(dir,{withFileTypes:true})){
  if(entry.isDirectory())for(const sub of await allFiles(path.join(dir,entry.name)))found.push(entry.name+'/'+sub);
  else if(entry.isFile())found.push(entry.name);
 }
 return found.sort();
}

// WebKit suppresses load handlers installed inside a script-disabled print
// frame. Observe the completed clone from the host that owns the renderer.
async function installMobileCanvas(out){
 const source=await fs.readFile(require.resolve('../windows/node_modules/html2canvas/dist/html2canvas.js'),'utf8');
 const start=source.indexOf('    var iframeLoader = function (iframe)');
 const end=source.indexOf('    var ignoredStyleProperties',start);
 assert.ok(start>=0&&end>start,'Review html2canvas iframe loading after a dependency update');
 function waitForPrintClone(iframe){
  return new Promise((resolve,reject)=>{
   const deadline=Date.now()+15000;
   const interval=setInterval(()=>{
    const doc=iframe.contentDocument;
    if(doc?.readyState==='complete'&&doc.body?.childNodes.length){
     clearInterval(interval);
     resolve(iframe);
    }else if(!iframe.isConnected||Date.now()>=deadline){
     clearInterval(interval);
     iframe.remove();
     reject(new Error('Predloga PDF se ni naložila.'));
    }
   },50);
  });
 }
 await fs.writeFile(path.join(out,'vendor','html2canvas.js'),
  source.slice(0,start)+'    var iframeLoader = '+waitForPrintClone.toString()+';\n'+source.slice(end));
}

async function build({integration=false,nativeGoogle=false,env=process.env}={}){
 const output=nativeGoogle?nativeGoogleOutput:integration?integrationOutput:defaultOutput;
 let nativeStage=null;
 if(nativeGoogle){
  assert.ok(integration,'Native Google requires a separate integration build.');
  const {makeStagingLinkPlan}=await import('./staging-link-plan.mjs');
  const {parseStagingEmails}=await import('./native-capacitor-google.mjs');
  const plan=makeStagingLinkPlan(env);
  nativeStage={nativeGoogleStaging:true,callbackOrigin:plan.origin,emails:parseStagingEmails(env.KAMENZAGI_MOBILE_TEST_EMAILS)};
 }
 let expectedOrigin=null;
 if(integration){
  const {readGoogleBuildEnvironment}=await import('../windows/offline-google-build-config.mjs');
  const {record,backend}=readGoogleBuildEnvironment(env);
  assert.equal(record.kind,'isolated','Mobile integration mode needs an explicit non-production project.');
  expectedOrigin=backend.origin;
 }
 const temp=await fs.mkdtemp(path.join(os.tmpdir(),'kamen-mobile-'));
 try{
  const rendered=path.join(temp,'renderer'),out=path.join(temp,'mobile');
  await prepare({out:rendered,env:integration?env:{}});
  await fs.mkdir(out);
  let html=await fs.readFile(path.join(rendered,integration?'connected-test.html':'index.html'),'utf8');
  assert.ok(html.includes('const connected='+integration+';'));
  assert.match(html,/const mobileOfflinePreview=false;/);
  assert.match(html,/const mobileNativeGoogle=false;/);
  if(integration){
   assert.ok(html.includes(`connect-src 'self' ${expectedOrigin};`));
   assert.ok(html.includes('TEST – ločeno okolje Supabase'));
   // The isolated phone mailbox is read-only. Do not mark messages read on open.
   for(const [start,end] of [
    ["if(r.message.labelIds?.includes('UNREAD')){try{await zgCall","box.replaceChildren();const back="],
    ["for(const [op,label] of [[m.labelIds?.includes('STARRED')","wrap.prepend(row);"],
    ["const toolbar=document.createElement('div');toolbar.style.cssText='display:flex;flex-wrap:wrap;gap:8px;margin:12px 0'","if(htmlParts.length)"],
    ["const replyBar=document.createElement('div');","const attachmentBox=document.createElement('div');"]
   ]){
    const from=html.indexOf(start),to=html.indexOf(end,from);
    assert.ok(from>=0&&to>from&&html.indexOf(start,from+1)<0,'Review mobile mailbox: '+start);
    html=html.slice(0,from)+html.slice(to);
   }
   for(const [marker,replacement] of [

    ['onclick="window.zagGmailConnect(this)">Poveži Gmail račun','disabled>Gmail · samo branje']
   ]){
    assert.equal(html.split(marker).length,2,'Review read-only mailbox hook: '+marker);
    html=html.replace(marker,replacement);
   }
  }else{
   assert.match(html,/connect-src 'self';/,'Mobile preview must not allow external connections');
   assert.ok(html.includes('TEST – samo izmišljeni podatki'));
  }
  // Local draft uses the shared selectors and print renderers, with no send path.
  for(const [start,end,replacement] of [
   ['let zgSending=false;', 'const zgNode=', `window.zagPreviewMail=button=>{
     const panel=button.closest('#zg-compose');
     panel.dataset.changed='0';
     return window.previewLocalMessage(button,mailState,[...zgFiles],zgDocumentPdf,zgPhotoPdf,getProjectAttachment,zgValidatePdf);
    };
`],
   ['const seq=++zgSignatureSeq;', 'let zgFiles=[];', 'void window.showDraftSignature?.(c);};\n'],
   ['onclick="zagSendMail(this)">Pošlji','</button></div><p class="help">Označene','onclick="zagPreviewMail(this)">Predogled sporočila']
  ]){
   const from=html.indexOf(start),to=html.indexOf(end,from);
   assert.ok(from>=0&&to>from&&html.indexOf(start,from+1)<0,'Review local compose hook: '+start);
   html=html.slice(0,from)+replacement+html.slice(to);
  }
  html=html.replace('Označene ponudbe, računi in fotografije se ob pošiljanju samodejno pretvorijo v ločene PDF-priponke.',
   'Pošiljanje je izključeno.</p><p data-draft-status role="status"></p><button type="button" class="btn" hidden data-retry-draft onclick="window.retryMailDraft()">Ponovi shranjevanje osnutka</button><strong>Poslovni podpis</strong><p data-signature style="white-space:pre-wrap"></p><p role="status" data-mail-status>')
   .replace('window.zagNewMail=()=>{',`window.zagClearDraft=()=>{if(confirm('Počistim besedilo in vse izbrane priponke?'))window.zagNewMail();};
    window.zagNewMail=()=>{`)
   .replace('onclick="zagPreviewMail(this)">Predogled sporočila</button>', 'onclick="zagPreviewMail(this)">Predogled sporočila</button><button type="button" class="btn" onclick="zagClearDraft()">Počisti osnutek</button>')
   .replace('function mailClient(v){','function mailClient(v){window.zagClearDeviceFiles?.();')
   .replace('let zgFiles=[];', `let zgFiles=[];window.zagClearDeviceFiles=()=>{zgFiles=[];};
    window.draftDeviceFiles={get:()=>[...zgFiles],set:files=>{zgFiles=files;},signature:()=>zgCall({action:'signature'})};`)
   .replace('onclick="zagNewMail()">＋ Novo sporočilo','onclick="zagMailCompose()">Pripravi sporočilo')
   .replace('window.zgSelectedAttachments=async function(){',`window.zgSelectedAttachments=async function(){
    const panel=document.getElementById('zg-compose');if(panel)panel.dataset.changed='1';window.draftChanged?.();`)
   .replace('</head>','<script defer src="./mobile-mail-preview.js"></script><style>#zgmail{grid-template-columns:minmax(0,1fr)!important}.zg-folders{flex-direction:row!important;overflow-x:auto}.zg-folders button{flex-shrink:0}#zg-compose .panel{min-width:0;overflow-wrap:anywhere}#zg-compose input,#zg-compose select{max-width:100%}#zg-compose .field{min-width:0}#zg-compose .actions{padding-bottom:env(safe-area-inset-bottom)}</style></head>');
  assert.ok(!html.includes('zagSendMail(this)')&&!html.includes("zgCall({action:'send'"));
  if(!integration){
   // Bind only after the standalone encrypted adapter has opened successfully.
   const save='window.zagPreviewSave=async next=>{await adapter.save(next);await sync?.save(next);};';
   const flush='await adapter.flush();await sync?.flush();';
   assert.equal(html.split(save).length,2);
   assert.equal(html.split(flush).length,2);
   html=html.replace(save,`let reminders;
    if(window.Capacitor?.isNativePlatform?.()){
     try{
      const {connectReminders}=await import('./mobile-reminder-ui.mjs');
      reminders=await connectReminders(()=>createOfflineSession('mobile-notices:preview',input.value),adapter);
     }catch{toast('Nastavitev opomnikov ni bilo mogoče odpreti.');}
    }
    window.zagPreviewSave=async next=>{await adapter.save(next);await sync?.save(next);await reminders?.refresh();};`)
    .replace(flush,flush+'await reminders?.flush();');
  }
  for(const [marker,scope] of [
   ['mountDesktopGoogle(null);gate.close();',"'preview'"],
   ['mountDesktopGoogle(null);\n  const lock=',"JSON.stringify([googleBuild.config.origin,userId])"],
   ['mountDesktopGoogle(identity,mobileIntegrationPreview?mobileMailbox(googleBuild,identity):window.zagGoogleServices);',"JSON.stringify([googleBuild.config.origin,identity.userId])"]
  ]){
   assert.equal(html.split(marker).length,2,'Review draft hook: '+marker);
   const end=marker.indexOf(';')+1;
   html=html.replace(marker,marker.slice(0,end)+`
    const {installMailDraft}=await import('./mobile-mail-draft.mjs');
    let mailVault;
    try{mailVault=await createOfflineSession('mobile-mail:'+${scope},input.value);
    await installMailDraft(mailVault,mailState,zagorcOfferCompany());}
    catch{
     await mailVault?.close().catch(()=>{});
     window.zagMailCompose=()=>toast('Osnutka ni mogoče odpreti. Ponovno odkleni profil.');
    }
   `+marker.slice(end));
  }
  for(const name of ['mobile-reminders.mjs','mobile-reminder-ui.mjs','mobile-mail-draft.mjs']){
   await fs.copyFile(path.join(__dirname,name),path.join(out,name));
  }
  await fs.writeFile(path.join(out,'index.html'),noBackend(html)
   .replaceAll('kamenzagi-dev://local/vendor/','./vendor/')
   .replace("default-src 'none';","default-src 'none'; manifest-src 'self';")
   .replace('const mobileOfflinePreview=false;', 'const mobileOfflinePreview='+!integration+';')
   .replace('const mobileIntegrationPreview=false;', 'const mobileIntegrationPreview='+integration+';')
   .replace('const mobileNativeGoogle=false;', 'const mobileNativeGoogle='+nativeGoogle+';')
   .replace('TEST – samo izmišljeni podatki','MOBILNI TEST – samo izmišljeni podatki')
   .replace('<title>TEST – ','<title>MOBILNI TEST – ')
   .replace('</head>','<link rel="stylesheet" href="./mobile.css"><script defer src="./mobile-preview.js"></script><script type="module" src="./mobile-agenda.mjs"></script><script defer src="./mobile-pdf.js"></script></head>'));
  for(const name of ['vendor','iskanje.js','obvestila.js','uporabniki.js','mail-links.js','logo kam.jpg','offline-notification-rules.mjs']){
   await fs.cp(path.join(rendered,name),path.join(out,name),{recursive:true});
  }
  await installMobileCanvas(out);
  for(const name of ['kamenZAGI.svg','kamen.webmanifest'])await fs.copyFile(path.join(root,name),path.join(out,name));
  const manifest=JSON.parse(await fs.readFile(path.join(out,'kamen.webmanifest'),'utf8'));
  manifest.name='kamenZAGI mobilni predogled';
  manifest.short_name='kamenZAGI TEST';
  manifest.id=nativeGoogle?'./?test=mobile-native-google':integration?'./?test=mobile-integration':'./?test=mobile';
  await fs.writeFile(path.join(out,'kamen.webmanifest'),JSON.stringify(manifest,null,2));
  for(const name of await fs.readdir(path.join(root,'windows'))){
   if(!/^offline-[a-z-]+\.mjs$/.test(name))continue;
   await fs.writeFile(path.join(out,name),noBackend(await fs.readFile(path.join(root,'windows',name),'utf8')));
  }
  for(const name of ['mobile.css','mobile-agenda.mjs','mobile-preview.js','mobile-pdf.js','mobile-mail-preview.js'])await fs.copyFile(path.join(__dirname,name),path.join(out,name));
  if(nativeStage){
   for(const name of ['mobile-oauth-handoff.mjs','native-google-flow.mjs']){
    await fs.copyFile(path.join(__dirname,name),path.join(out,name));
   }
   const adapter=await fs.readFile(path.join(__dirname,'native-capacitor-google.mjs'),'utf8');
   await fs.writeFile(path.join(out,'native-capacitor-google.mjs'),adapter.replaceAll("from '../windows/","from './"));
   await fs.writeFile(path.join(out,'mobile-native-google-config.mjs'),'export default '+JSON.stringify(nativeStage)+';\n');
  }
  const files=await allFiles(out);
  if(!nativeStage){
   const hash=createHash('sha256');
   for(const entry of files){hash.update(entry+'\0');hash.update(await fs.readFile(path.join(out,entry)));}
   const worker=await fs.readFile(path.join(__dirname,'mobile-sw.js'),'utf8');
   hash.update(worker);
   const id=hash.digest('hex').slice(0,20);
   await fs.writeFile(path.join(out,'mobile-sw.js'),
    'const VERSION='+JSON.stringify(id)+', STATIC='+JSON.stringify(files)+';\n'+worker);
  }
  assert.ok(!(await allFiles(out)).includes('connected-test.html'));
  await fs.rm(output,{recursive:true,force:true});
  await fs.cp(out,output,{recursive:true});
  console.log('Prepared isolated mobile preview with '+files.length+' cached assets. No backend was accessed.');
 }finally{await fs.rm(temp,{recursive:true,force:true});}
}
if(require.main===module)build({integration:process.argv.includes('--isolated'),nativeGoogle:process.argv.includes('--native-google')}).catch(error=>{console.error(error.message);process.exitCode=1;});
module.exports={build};
