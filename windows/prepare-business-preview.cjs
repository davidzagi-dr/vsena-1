const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
async function prepare({out=path.join(__dirname, 'generated-business-preview'),env=process.env}={}) {
fs.rmSync(path.join(out,'google-build.json'),{force:true});
fs.rmSync(path.join(out,'business-entry'),{force:true});
fs.rmSync(path.join(out,'desktop-update.json'),{force:true});
const {readGoogleBuildEnvironment} = await import('./offline-google-build-config.mjs');
const {record, backend} = readGoogleBuildEnvironment(env);
const {updateBuildConfig}=require('./desktop-update-verifier.cjs');
const update=updateBuildConfig(env.KAMENZAGI_DESKTOP_UPDATE_CONFIG,{isolated:record.kind==='isolated',version:require('./package.json').version,arch:'x64'});
const assets = ['iskanje.js','obvestila.js','uporabniki.js','mail-links.js','kamen.webmanifest','logo kam.jpg'];
const dependencies = [
 ['https://cdnjs.cloudflare.com/ajax/libs/qrcode-generator/1.4.4/qrcode.min.js','qrcode-generator/qrcode.js','qrcode.js'],
 ['https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2','@supabase/supabase-js/dist/umd/supabase.js','supabase.js']
];
let html = fs.readFileSync(path.join(root,'index.html'),'utf8');
const marker = 'const localPreview=false;';
if (html.split(marker).length !== 2) throw new Error('Expected exactly one local preview flag');
html = html.replace(marker, 'const localPreview=true;');
html = html.replace('<title>', '<title>TEST – ');
const policy = "<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; frame-src 'self' blob: about:; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'\">";
if (!html.includes('<head>')) throw Error('Missing document head');
html = html.replace('<head>', '<head>'+policy);
html = html.replace('<body>', '<body><div style="position:fixed;bottom:0;right:0;z-index:2147483647;background:#8b2525;color:white;padding:8px;pointer-events:none">TEST – samo izmišljeni podatki</div>');
const saveMarker = 'const save=()=>{try{localStorage.setItem(key,JSON.stringify(db));window.zagSyncSave?.()}catch(e){toast(\'Shranjevanje ni uspelo – izvozi varnostno kopijo.\')}};';
if(html.split(saveMarker).length!==2)throw Error('Business save hook changed');
html=html.replace(saveMarker, "const save=()=>{if(!window.zagPreviewSave){toast('Testna shramba ni odklenjena.');return;}window.zagPreviewSave(JSON.parse(JSON.stringify(db))).catch(()=>toast('Šifrirano shranjevanje ni uspelo.'));};");
// The shared web renderer persists JSON snapshots, sync metadata, and print
// cache values in its native web profile. Packaged desktop data must never
// fall back to those stores, even if a future route reaches a web helper.
const desktopAuthGuard = String.raw`if(localPreview && !/access_token|refresh_token|type=recovery|[?&]code=/.test(location.hash+location.search)){`;
if (html.split(desktopAuthGuard).length !== 2) throw Error('Business auth guard changed');
html=html.replace(desktopAuthGuard,'if(localPreview){');
const legacyAttachmentOpen='function attachmentsDb(){';
if (html.split(legacyAttachmentOpen).length !== 2) throw Error('Legacy attachment store changed');
html=html.replace(legacyAttachmentOpen,legacyAttachmentOpen+"throw Error('Spletna shramba priponk v namizni aplikaciji ni na voljo.');");
html=html.replace(/\blocalStorage\b/g,'zagDesktopDisabledWebStorage');
html=html.replace(policy,policy+"<script>const zagDesktopDisabledWebStorage=Object.freeze({getItem:()=>null,setItem:()=>{throw Error('Nešifrirano shranjevanje v namizni aplikaciji ni na voljo.');}});</script>");

html=html.replace(/<\/body><\/html>\s*$/, `<script type="module">
import {createOfflineSession} from "./offline-session.mjs";
import {openBusinessAdapter} from "./offline-business-adapter.mjs";
import {openBusinessPhotos} from "./offline-business-photos.mjs";
import {createAccessGuard,lockWorkspace,forgetOfflineAccess} from "./offline-access-guard.mjs";
import {mountAccountPicker,profileEmail} from "./offline-account-picker.mjs";
import {mountConnectionCheck} from "./offline-connection-check.mjs";
import {protectSaves} from "./offline-save-recovery.mjs";
import {openPreviewSyncBridge} from "./offline-preview-sync-bridge.mjs";
import {openAuthenticatedBusinessBridge} from "./offline-authenticated-business-bridge.mjs";
import {createDesktopAuth} from "./offline-cloud-auth.mjs";
import {mobileMailbox} from "./offline-mobile-mail.mjs";
import {mountDesktopGoogle} from "./offline-google-view.mjs";
import {openRememberedLogin} from "./offline-remembered-login.mjs";
import {unlockLocalBusiness} from "./offline-local-unlock.mjs";
import {openLocalBusinessEditor} from "./offline-local-business-editor.mjs";
import {openTestAttachmentQueue} from "./offline-test-attachment-queue.mjs";
import {openAuthenticatedAttachments} from "./offline-authenticated-attachments.mjs";
import {openAttachmentCatalog} from "./offline-attachment-catalog.mjs";
import {moveDraftAttachments} from "./offline-draft-attachments.mjs";
import {desktopEvents,desktopNotifier} from "./offline-desktop-notifier.mjs";
import * as notificationRules from "./offline-notification-rules.mjs";
import {createGoogleService} from "./offline-google-service.mjs";
import {desktopUserAdmin} from "./offline-user-admin.mjs";
import {createUpdateGuard,desktopUpdateOverlay} from "./offline-update-guard.mjs";
const connected=false; // Enabled only in a separately generated test entry.
const mobileOfflinePreview=false; // Enabled only in the isolated mobile package.
const mobileIntegrationPreview=false; // Opt-in mobile SDK integration fixture.
const mobileNativeGoogle=false; // Enabled only in the distinct native staging assets.
const googleBuild=null;
const gate=document.createElement('dialog');
gate.innerHTML=connected?'<form><h2>TEST – povezava s Supabase</h2><input name="email" type="email" required placeholder="E-pošta"><input name="loginPassword" type="password" required placeholder="Geslo za prijavo"><input name="vault" type="password" minlength="12" required placeholder="Ločeno lokalno geslo"><label><input type="checkbox" name="remember"> Ohrani prijavo na tem računalniku</label><button>Prijava</button><button type="submit" value="resume" formnovalidate>Nadaljuj shranjeno prijavo</button><button type="submit" value="google" formnovalidate>Prijava z Google</button><button type="submit" value="offline" formnovalidate>Odpri brez interneta</button><p role="status"></p></form>':'<form><h2>Odkleni testno shrambo</h2><p>Izberi izmišljeno geslo z vsaj 12 znaki. Ob naslednjem zagonu uporabi isto. Ne uporabljaj poslovnega gesla.</p><input type="password" minlength="12" required autocomplete="off"><button>Odkleni</button><p role="status"></p></form>';
document.body.append(gate);
const supportsMobileGoogle=mobileNativeGoogle&&window.Capacitor?.isNativePlatform?.()===true&&
 ['ios','android'].includes(window.Capacitor.getPlatform?.())&&['App','Browser'].every(name=>window.Capacitor.isPluginAvailable?.(name)===true);
let cancelMobileGoogle=null;
if(mobileIntegrationPreview){
 if(!supportsMobileGoogle)gate.querySelector('button[value=google]').remove();
 gate.querySelector('h2').textContent='MOBILNI TEST – ločena prijava';
 const note=document.createElement('p');
 note.textContent=supportsMobileGoogle?'Uporabi izključno odobren testni Google račun.':
  mobileNativeGoogle?'Google preizkus zahteva namensko izvorno aplikacijo z vtičnikoma App in Browser.':
  'Samo sintetični računi. Mobilna Google prijava še ni na voljo.';
 gate.querySelector('h2').after(note);
 if(mobileNativeGoogle){
  const password=gate.querySelector('[name=loginPassword]');password.hidden=true;password.disabled=true;
  const passwordLogin=gate.querySelector('button');passwordLogin.hidden=true;
  if(!supportsMobileGoogle)for(const control of gate.querySelectorAll('button,input'))control.disabled=true;
  else {
   const cancel=Object.assign(document.createElement('button'),{type:'button',textContent:'Prekliči Google prijavo',hidden:true});
   cancel.onclick=()=>cancelMobileGoogle?.();
   gate.querySelector('button[value=google]').after(cancel);
   gate.cancelGoogle=cancel;
  }
 }
}
if(connected&&googleBuild?.kind!=='isolated'){
 const info=document.createElement('p');info.textContent='Ta razvojni paket ne dostopa do poslovne baze. Za spletno prijavo potrebuješ posebej pripravljen izolirani paket.';
 gate.querySelector('h2').after(info);
}
function mountSyncControls(...controls){
 if(mobileIntegrationPreview){
  const toolbar=document.createElement('section');toolbar.className='mobile-sync';toolbar.setAttribute('aria-label','Sinhronizacija');
  for(const control of controls){control.removeAttribute('style');if(control.tagName==='BUTTON')control.className='btn secondary';}
  toolbar.append(...controls);document.getElementById('app').before(toolbar);return;
 }
 document.body.append(...controls);
}
async function connectProfileNotifications(userId,password,records,identity=null){
 if(mobileIntegrationPreview){
  if(!window.Capacitor?.isNativePlatform?.()||googleBuild?.kind!=='isolated')return null;
  try{
   const {connectReminders}=await import('./mobile-reminder-ui.mjs');
   const scope=JSON.stringify([googleBuild.config.origin,userId]);
   return await connectReminders(()=>createOfflineSession('mobile-notices:'+scope,password),records,true);
  }catch{toast('Opomniki niso pripravljeni. Preveri dovoljenja in ponovno odpri aplikacijo.');return null;}
 }
 if(!window.zagDesktopNotifications)return null;
 let session;
 try{
  session=await createOfflineSession('desktop-notifications:'+userId,password);
  let backup=null,checkedAt=0;
  const read=identity?createGoogleService({...identity,request:(service,body,token)=>window.zagGoogleServices.request(service,body,token)}):null;
  const notifier=await desktopNotifier({session,engine:notificationRules,desktop:window.zagDesktopNotifications,events:async(clock,rules,time)=>{
   if(read&&rules.backup.enabled&&clock.time>=rules.backup.time&&navigator.onLine&&time.getTime()-checkedAt>=1800000){
    checkedAt=time.getTime();
    try{backup=await read('drive-backup',{action:'status'});}catch{backup=null;}
   }
   return desktopEvents(db,backup,clock);
  }});
  window.zagPlanExit=()=>notifier.planExit(desktopEvents(db,null,notificationRules.localClock(new Date())));
  window.zagConfirmExit=()=>notifier.confirmExit();
  const mount=()=>{void window.kamenPush.mount(document.getElementById('kamen-push-panel'),notifier.call,userId,{desktop:true});};
  const observer=new MutationObserver(mount);observer.observe(document.getElementById('app'),{childList:true});
  const unlisten=notifier.listen((kind,id)=>{
   if(gate.open||document.querySelector('dialog[open],#overlay,#docForm,#expenseForm,#zg-compose:not([hidden])')){toast('Najprej zaključi odprti obrazec.');return;}
   window.kamenPush.openRecord(kind,id);
  });
  const tick=()=>{void notifier.tick().catch(error=>console.warn('Namizna obvestila:',error.message));};
  const timer=setInterval(tick,60000);
  window.addEventListener('online',tick);
  return {start(){mount();tick();},flush:()=>notifier.flush(),async close(){delete window.zagPlanExit;delete window.zagConfirmExit;clearInterval(timer);observer.disconnect();window.removeEventListener('online',tick);unlisten();await notifier.close();}};
 }catch(error){await session?.close().catch(()=>{});console.warn('Namizna obvestila:',error.message);return null;}
}
gate.addEventListener('cancel',e=>e.preventDefault());
if(connected&&(!mobileNativeGoogle||supportsMobileGoogle))mountAccountPicker(gate,localStorage);
gate.showModal();
// Uvod je samo vizualna plast nad že aktivnim obrazcem.
if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
 const intro = document.createElement('div');
 intro.id = 'kamen-intro';
 intro.style.cssText = 'position:fixed;inset:0;background:#000;color:white;display:grid;place-items:center;z-index:10;cursor:pointer;overflow:hidden';
 const film = new Image();
 film.alt = '';
 film.style.cssText = 'position:absolute;width:100%;height:100%;object-fit:contain;background:black';
 const title = document.createElement('strong');
 title.textContent = 'kamenZAGI';
 title.style.cssText = 'font:600 clamp(32px,9vw,84px) system-ui;letter-spacing:.04em';
 const skip = document.createElement('span');
 skip.textContent = 'Preskoči';
 skip.setAttribute('role','button');
 skip.tabIndex = 0;
 skip.style.cssText = 'position:absolute;right:14px;top:calc(12px + env(safe-area-inset-top));padding:14px;background:#000b;border-radius:22px;font:14px system-ui';
 intro.append(title,film,skip);
 gate.append(intro);
 const events = new AbortController();
 const options = {signal:events.signal};
 let reveal;
 const limit = setTimeout(finish,3100);
 function finish(){
  clearTimeout(limit);
  clearTimeout(reveal);
  events.abort();
  intro.remove();
 }
 intro.addEventListener('click',finish,options);
 gate.addEventListener('keydown',finish,options);
 gate.addEventListener('input',finish,options);
 gate.addEventListener('close',finish,options);
 film.addEventListener('error',finish,options);
 film.src = 'data:image/gif;base64,${fs.readFileSync(path.join(__dirname,'uvod.gif')).toString('base64')}';
 reveal = setTimeout(()=>film.remove(),1600);
}
gate.querySelector('form').onsubmit=async e=>{
 e.preventDefault();const input=gate.querySelector(connected?'[name=vault]':'input'),button=gate.querySelector('button');if(button.disabled)return;button.disabled=true;
 const busyFields=connected?[...gate.querySelectorAll('input:enabled,select:enabled,button[type=submit]:enabled')]:[];
 for(const field of busyFields)field.disabled=true;
 let session,auth,syncSession,photoSession,catalogSession,remembered,notifications;
 try{if(connected){
 if(mobileNativeGoogle&&(!supportsMobileGoogle||!['google','resume','offline'].includes(e.submitter?.value)))
  throw Error('Za ta preizkus uporabi namensko izvorno aplikacijo in testni Google račun.');
 const localOnly=e.submitter?.value==='offline';
 let email=gate.querySelector('[name=email]').value.trim().toLowerCase();
 if(localOnly){
  const userId=localStorage.getItem('windows-test-user:'+email);
  if(!userId||input.value.length<12)throw Error('Najprej se prijavi prek spleta.');
  const unlocked=await unlockLocalBusiness(userId,input.value);syncSession=unlocked.session;
  const editor=await openLocalBusinessEditor(syncSession);db=editor.data;let base=structuredClone(db),tail=Promise.resolve();
  window.zagPreviewSave=next=>{const snapshot=structuredClone(next);const task=tail.then(async()=>{await editor.save(snapshot,base);base=snapshot;void notifications?.refresh?.();});tail=task.catch(()=>{});return task;};
  photoSession=await createOfflineSession('business-cloud-photos:'+userId,input.value);
  catalogSession=await createOfflineSession('business-cloud-catalog:'+userId,input.value);
  const catalog=await openAttachmentCatalog(catalogSession);
  const localPhotos=document.createElement('span');
  localPhotos.style.cssText='position:fixed;bottom:8px;left:12px;z-index:2147483646;background:var(--card,#fff)';
  const photos=openTestAttachmentQueue({catalog,onPending:count=>{localPhotos.textContent='Priponke za prenos: '+(count??'?')+' · Izbrisi: '+catalog.pendingDeletes();},session:photoSession,workspaceId:'windows-test',online:()=>false,send:async()=>{throw Error('Lokalna seja.');},canUpload:async()=>false});
  let photoTail=Promise.resolve(),photoFailure=null;
  const photoTask=fn=>{const task=photoTail.then(fn);photoTail=task.catch(error=>{photoFailure=error;});return task;};
  window.zagPreviewPhotoList=async projectId=>Promise.all(catalog.list(projectId).map(async f=>({...f,blob:(await photos.load(f.id)).blob})));
  window.zagPreviewPhotoLoad=async id=>{const f=catalog.get(id);return f?{...f,blob:(await photos.load(id)).blob}:null;};
  window.zagPreviewPhotoSave=(projectId,files)=>photoTask(async()=>{for(const file of Array.from(files||[])){const metadata={id:crypto.randomUUID(),projectId,name:file.name||'priponka',type:file.type,created:Date.now()};await photos.save(metadata,file);await catalog.add(metadata);}await refreshProjectAttachments();});
  window.zagPreviewPhotoTransfer=(from,to)=>photoTask(()=>moveDraftAttachments(catalog,photos.load,(metadata,blob)=>photos.save(metadata,blob),from,to));
  window.zagPreviewPhotoRemove=id=>photoTask(async()=>{if(catalog.get(id)&&confirm('Odstranim testno fotografijo?')){await catalog.markDeleted(id);await photos.report();await refreshProjectAttachments();}});
  notifications=await connectProfileNotifications(userId,input.value,editor);
  window.zagPreviewFlush=async()=>{await tail;await editor.flush();await notifications?.flush();await photoTail;if(photoFailure)throw photoFailure;await catalog.flush();};
  protectSaves({conflict:()=>!!editor.conflictDraft});
  window.zagIssueInvoice=async()=>{throw Error('Za izdajo računa je potrebna povezava.');};
  const reconnect=document.createElement('button');reconnect.textContent='Brez povezave – ponovno se prijavi za sinhronizacijo';reconnect.style.cssText='position:fixed;bottom:40px;right:12px;z-index:2147483646';
  reconnect.disabled=!navigator.onLine;
  const review=document.createElement('button');review.textContent='Preglej konfliktne spremembe';
  review.style.cssText='position:fixed;bottom:96px;right:12px;z-index:2147483646';
  const reviewState=()=>{
   const blocked=!!editor.conflictDraft;
   review.hidden=!blocked;
   document.getElementById('app').inert=blocked;
   document.getElementById('nav').inert=blocked;
  };
  review.onclick=()=>reviewConflict(editor,async(expected,resolved)=>{
   await tail;await editor.resolveConflict(expected,resolved);
   db=editor.data;base=structuredClone(db);reviewState();void notifications?.refresh?.();
  });
  mountSyncControls(reconnect,review,localPhotos);await photos.report();reviewState();
  const updateConnection=()=>{reconnect.disabled=!navigator.onLine;reconnect.textContent=navigator.onLine?'Povezava obnovljena – prijavi se za sinhronizacijo':'Brez internetne povezave';};
  window.addEventListener('online',updateConnection);window.addEventListener('offline',updateConnection);updateConnection();
  reconnect.onclick=async()=>{
   if(!navigator.onLine||!confirm('Shranim lokalne spremembe in ponovno odprem prijavo?'))return;
   reconnect.disabled=true;
   try{await window.zagPreviewFlush();await photos.close();await catalog.close();await photoSession.close();await editor.close();await notifications?.close();location.reload();}
   catch(error){reconnect.disabled=false;toast('Ponovna prijava ni uspela: '+error.message);}
  };
  mountDesktopGoogle(null);
  const lock=document.createElement('button');lock.className='btn';lock.textContent='Zakleni';
  lock.onclick=async()=>{try{await window.zagPreviewFlush();await notifications?.close();location.reload();}catch{toast('Shranjevanje ni uspelo.');}};
  lock.dataset.sessionAction='lock';document.querySelector('.sidefoot').replaceChildren(lock);
  gate.close();render();notifications?.start();toast('Lokalno delo – za sinhronizacijo se ponovno prijavi prek spleta.');return;
 }
 if(mobileNativeGoogle){
  const [{createCapacitorStagingGoogle},{default:stage}]=await Promise.all([
   import('./native-capacitor-google.mjs'),import('./mobile-native-google-config.mjs')
  ]);
  auth=createCapacitorStagingGoogle({capacitor:window.Capacitor,stage,googleBuild,createClient:window.supabase.createClient});
  if(!auth)throw Error('Mobilna Google prijava ni na voljo.');
 }else auth=createDesktopAuth(window.supabase.createClient,googleBuild?.config,googleBuild?.policy);
 let identity;
 const resume=e.submitter?.value==='resume';
 const remember=resume||gate.querySelector('[name=remember]').checked;
 if(resume){
  if(input.value.length<12)throw Error('Vnesi lokalno geslo z najmanj 12 znaki.');
  const userId=localStorage.getItem('windows-test-user:'+email);
  if(!userId)throw Error('Na tej napravi ni shranjene prijave.');
  remembered=await openRememberedLogin(userId,input.value);
  identity=await auth.resume(remembered.refreshToken,userId);
  email=profileEmail(identity,email,localStorage);
 }else if(e.submitter?.value==='google'){
  if(mobileIntegrationPreview&&!mobileNativeGoogle)throw Error('Mobilna Google prijava še ni na voljo.');
  if(input.value.length<12)throw Error('Vnesi lokalno geslo z najmanj 12 znaki.');
  if(mobileNativeGoogle){
   cancelMobileGoogle=auth.cancel;gate.cancelGoogle.hidden=false;
   try{identity=await auth.signIn();}
   finally{cancelMobileGoogle=null;gate.cancelGoogle.hidden=true;}
  }else{
   try{const redirect=await window.zagGoogleDesktop.begin();const url=await auth.beginGoogleLogin(redirect);const code=await window.zagGoogleDesktop.complete(url);identity=await auth.finishGoogleLogin(code);}
   finally{await window.zagGoogleDesktop.cancel();}
  }
  email=profileEmail(identity,email,localStorage);
 }else identity=await auth.login(gate.querySelector('[name=email]').value,gate.querySelector('[name=loginPassword]').value);
 syncSession=await createOfflineSession('business-cloud-test:'+identity.userId,input.value);
 if(!remembered)remembered=await openRememberedLogin(identity.userId,input.value);
 if(remember)await remembered.follow(identity.client.auth);
 else if(remembered.refreshToken)await remembered.forget();
 let incoming=null,ready=false,localVersion=0,incomingVersion=0,saveBlocked=null;
 const notice=document.createElement('button');notice.textContent='Na voljo so novi podatki – osveži';notice.hidden=true;notice.style.cssText='position:fixed;bottom:40px;right:12px;z-index:2147483646';
 const syncBadge=document.createElement('span');syncBadge.style.cssText='position:fixed;bottom:8px;left:12px;z-index:2147483646;background:var(--card,#fff);color:var(--text,#222);padding:6px 10px;border-radius:6px';syncBadge.setAttribute('role','status');mountSyncControls(syncBadge,notice);
 const labels={offline:'Brez povezave',syncing:'Sinhronizacija …',synced:'Sinhronizirano',pending:'Čaka na sinhronizacijo',retry:'Napaka prenosa – ponovni poskus',conflict:'Potreben pregled sprememb','auth-required':'Potrebna ponovna prijava',initialized:'Podatki naloženi'};
 const guard=createAccessGuard(identity.client,identity.userId,()=>{
  lockWorkspace(identity.userId,async()=>{
   const settled=await Promise.allSettled([remembered.forget(),notifications?.disableForLogout?.(),window.zagPreviewFlush?.()]);
   await notifications?.close();
   await auth.logout();
   if(settled.some(result=>result.status==='rejected'))throw Error('Zaključek seje ni potrjen.');
  });
 });
 let retryPhotos=()=>{},syncLabel='',uploads=null;
 const renderStatus=()=>{
  const removals=photoCatalog?.pendingDeletes()||0;
  const waiting=uploads!==0||removals>0;
  syncBadge.textContent=(waiting&&syncLabel===labels.synced?'Podatki usklajeni':syncLabel)+
   (waiting?' · Priponke za prenos: '+(uploads??'?')+' · Izbrisi: '+removals:'');
 };
 let photoCatalog=null;
 const bridge=await openAuthenticatedBusinessBridge({...identity,session:syncSession,online:()=>navigator.onLine,events:window,onStatus:s=>{gate.querySelector('[role=status]').textContent=s;syncLabel=saveBlocked&&s!=='conflict'?'Ni shranjeno na napravi':labels[s]||s;renderStatus();if(s==='synced'&&uploads!==0)retryPhotos();},onData:snapshot=>{if(!ready)return;void notifications?.refresh?.();incoming=snapshot;incomingVersion=localVersion;notice.hidden=false;}});
 guard.ensureOpen();
 localStorage.setItem('windows-test-user:'+email,identity.userId);
 db=bridge.data;
 window.zagIssueInvoice=async id=>{
  if(!navigator.onLine||saveBlocked)throw Error('Najprej sinhroniziraj osnutek.');
  const version=localVersion;
  await saveTail;await bridge.flush();
  if(saveBlocked||version!==localVersion)throw Error('Podatki so se spremenili.');
  const year=new Intl.DateTimeFormat('sl-SI',{year:'2-digit',timeZone:'Europe/Ljubljana'}).format(new Date());
  await bridge.issueTestInvoice(id,year);
  if(version!==localVersion){incoming=bridge.data;incomingVersion=localVersion;notice.hidden=false;return;}
  db=bridge.data;displayedBase=structuredClone(db);incoming=null;notice.hidden=true;dirty=false;render();
 };
 let displayedBase=structuredClone(db),saveTail=Promise.resolve();
 window.zagPreviewSave=next=>{
  localVersion++;const version=localVersion,snapshot=structuredClone(next);
  const task=saveTail.then(async()=>{
   if(bridge.conflictDraft)throw saveBlocked||Error('SYNC_CONFLICT: potreben pregled');
   try{await bridge.save(snapshot,displayedBase);displayedBase=snapshot;void notifications?.refresh?.();
    if(saveBlocked){syncLabel=navigator.onLine?labels.pending:labels.offline;renderStatus();}
    saveBlocked=null;
    notice.textContent='Na voljo so novi podatki – osveži';
    incoming=bridge.data;incomingVersion=localVersion;notice.hidden=false;
    if(version===localVersion)dirty=false;
   }catch(error){saveBlocked=error;notice.textContent='Preglej konfliktne spremembe';notice.hidden=!bridge.conflictDraft;throw error;}
  });
  saveTail=task.catch(()=>{});return task;
 };
 let dirty=false;
 document.addEventListener('input',e=>{if(ready&&!e.target.closest('#mobile-reminders'))dirty=true;},true);
 document.addEventListener('change',e=>{if(ready&&!e.target.closest('#mobile-reminders'))dirty=true;},true);
 const idle=()=>!dirty&&!document.querySelector('form:not([hidden]):not(dialog form):not(#mobile-reminders form),dialog[open],[contenteditable=true],input:focus,textarea:focus,select:focus');
 const applyIncoming=async manual=>{if(saveBlocked||!incoming||incomingVersion!==localVersion)return;if(manual){if(!confirm('Osvežim podatke? Nedokončani vnosi v odprtem obrazcu se lahko izgubijo.'))return;}else if(!idle())return;try{await saveTail;await bridge.flush();if(saveBlocked||!incoming||incomingVersion!==localVersion||(!manual&&!idle()))return;db=bridge.data;displayedBase=structuredClone(db);incoming=null;notice.hidden=true;dirty=false;render();}catch{notice.hidden=false;}};
 // Function declaration also serves the local-only branch before online login.
 function reviewConflict(bridge,commitReview){
  const draft=bridge.conflictDraft;if(!draft)return;
  const dialog=document.createElement('dialog');
  const heading=document.createElement('h2');heading.textContent='Pregled konfliktnih sprememb';dialog.append(heading);
  const reason=document.createElement('p');reason.textContent=draft.reason;dialog.append(reason);
  for(const [label,data] of [['Moje neshranjene spremembe',draft.data],['Trenutni lokalni podatki',bridge.data]]){
   const details=document.createElement('details'),summary=document.createElement('summary'),pre=document.createElement('pre');
   summary.textContent=label;pre.textContent=JSON.stringify(data,null,2);pre.style.cssText='max-height:30vh;overflow:auto;white-space:pre-wrap;overflow-wrap:anywhere';details.append(summary,pre);dialog.append(details);
  }
  const expected=bridge.data;
  const keep=document.createElement('button');keep.textContent='Obdrži trenutne podatke in zavrzi konfliktni osnutek';
  keep.onclick=async()=>{
   if(!confirm('Ali res želiš zavreči neshranjene spremembe iz konfliktnega osnutka?'))return;
   keep.disabled=true;
   try{await commitReview(expected,expected);dialog.close();render();toast('Konflikt razrešen.');}
   catch(error){keep.disabled=false;reason.textContent='Razrešitev ni uspela: '+error.message;}
  };dialog.append(keep);
  const mine=document.createElement('button');mine.textContent='Predogled mojih sprememb';
  mine.onclick=()=>{
   try{
    const choices=new Map(),controls=document.createElement('fieldset');
    controls.style.cssText='display:grid;gap:12px;min-width:0;max-width:100%';
    const legend=document.createElement('legend');legend.textContent='Izberi vrednost za vsako sporno polje';controls.append(legend);
    const keyOf=f=>JSON.stringify([f.collection,f.id,f.key]);
    const describe=v=>v===undefined?'Ni podatka':v===''?'Prazno':typeof v==='object'?JSON.stringify(v,null,2):v;
    let resolved=bridge.previewKeepMine(expected,f=>{
     const row=document.createElement('div'),label=document.createElement('label'),select=document.createElement('select');
     row.style.cssText='white-space:pre-wrap;overflow-wrap:anywhere;min-width:0';
     label.textContent=(f.name||f.id)+' · '+f.label+' ';
     select.setAttribute('aria-label',f.label+' – '+(f.name||f.id));
     select.style.cssText='width:100%;min-height:44px';
     select.add(new Option('Izberi vrednost …',''));
     select.add(new Option('Moja vrednost','mine'));select.add(new Option('Druga vrednost','theirs'));
     label.append(select);row.append(label);
     for(const [text,value] of [['Prej',f.before],['Moja vrednost',f.mine],['Druga vrednost',f.theirs]]){
      const line=document.createElement('div');line.textContent=text+': '+describe(value);row.append(line);
     }
     choices.set(keyOf(f),select);controls.append(row);return 'mine';
    });
    const preview=document.createElement('pre');preview.textContent=JSON.stringify(resolved,null,2);preview.style.cssText='max-height:30vh;overflow:auto;white-space:pre-wrap;overflow-wrap:anywhere';
    const accept=document.createElement('button');accept.textContent='Potrdi združene podatke';
    if(choices.size){
     const remaining=document.createElement('p');remaining.setAttribute('role','status');
     dialog.append(controls,remaining);
     const incomplete=()=>{
      const count=[...choices.values()].filter(select=>!select.value).length;
      remaining.textContent=count?'Število polj brez izbire: '+count:'Vsa sporna polja so izbrana.';
      if(count){accept.disabled=true;preview.textContent='Za predogled izberi vrednost za vsako polje.';}
      return count>0;
     };
     incomplete();
     controls.onchange=()=>{
      if(incomplete())return;
      try{
       resolved=bridge.previewKeepMine(expected,f=>choices.get(keyOf(f))?.value);
       preview.textContent=JSON.stringify(resolved,null,2);accept.disabled=false;
      }catch(error){accept.disabled=true;reason.textContent=error.message;}
     };
    }
    mine.disabled=true;dialog.append(preview,accept);
    accept.onclick=async()=>{
     if(accept.disabled||[...choices.values()].some(select=>!select.value))return;
     if(!confirm('Potrdi prikazane podatke? Uporabljene bodo prikazane vrednosti. Pri ostalih spornih zapisih ima prednost tvoja različica. Konfliktnih ponudb in računov ni mogoče samodejno prepisati.'))return;
     accept.disabled=true;keep.disabled=true;controls.disabled=true;
     try{await commitReview(expected,resolved);dialog.close();render();toast('Konflikt razrešen.');}
     catch(error){accept.disabled=false;keep.disabled=false;controls.disabled=false;reason.textContent='Razrešitev ni uspela: '+error.message;}
    };
   }catch(error){reason.textContent=error.message;}
  };dialog.append(mine);
  const close=document.createElement('button');close.textContent='Zapri pregled';close.onclick=()=>dialog.close();dialog.append(close);
  dialog.addEventListener('close',()=>dialog.remove(),{once:true});document.body.append(dialog);dialog.showModal();
 };
 const commitOnlineReview=async(expected,resolved)=>{
  await saveTail;await bridge.resolveConflict(expected,resolved);saveBlocked=null;
  db=bridge.data;displayedBase=structuredClone(db);incoming=null;
  notice.textContent='Na voljo so novi podatki – osveži';notice.hidden=true;dirty=false;
 };
 notice.onclick=()=>{if(bridge.conflictDraft)reviewConflict(bridge,commitOnlineReview);else void applyIncoming(true);};
 if(bridge.conflictDraft){saveBlocked=Error('SYNC_CONFLICT: potreben pregled');notice.textContent='Preglej konfliktne spremembe';notice.hidden=false;}
 setInterval(()=>{if(!ready)return;if(bridge.conflictDraft){saveBlocked=Error('SYNC_CONFLICT: potreben pregled');notice.textContent='Preglej konfliktne spremembe';notice.hidden=false;return;}if(incoming)void applyIncoming(false);},1000);
 photoSession=await createOfflineSession('business-cloud-photos:'+identity.userId,input.value);
 catalogSession=await createOfflineSession('business-cloud-catalog:'+identity.userId,input.value);
 const catalog=await openAttachmentCatalog(catalogSession);
 photoCatalog=catalog;
 const photos=openAuthenticatedAttachments({...identity,catalog,onPending:count=>{uploads=count;renderStatus();},workspaceId:'windows-test',session:photoSession,online:()=>navigator.onLine,events:window});
 await photos.report();
 retryPhotos=()=>{void photos.drain().catch(()=>{});};
 let photoTail=Promise.resolve(),photoError=null,attachmentVersion=0;
 window.zagPreviewPhotoSave=(projectId,files)=>{
 const task=photoTail.then(async()=>{for(const file of Array.from(files||[])){const metadata=await photos.save(projectId,file);await catalog.add(metadata);}await refreshProjectAttachments();toast('Fotografije shranjene lokalno.');});
 attachmentVersion++;photoTail=task.then(()=>{photoError=null;},error=>{photoError=error;toast('Shranjevanje fotografij ni uspelo.');});return task;
 };
 let viewedProject=null,pullTail=Promise.resolve();
 const pullPhotos=projectId=>{
  const task=pullTail.then(async()=>{try{if(navigator.onLine)await photos.pull(projectId,catalog);}finally{renderStatus();}});
  attachmentVersion++;pullTail=task.catch(()=>{});return task;
 };
 window.zagPreviewPhotoList=async projectId=>{
  viewedProject=projectId;
  try{await pullPhotos(projectId);}catch(error){console.warn('Prenos fotografij ni uspel:',error);}
  return Promise.all(catalog.list(projectId).map(async f=>({...f,blob:(await photos.load(f.id)).blob})));
 };
 const syncPhotoProjects=async()=>{
  if(!navigator.onLine)return;
  await photoTail;
  const projects=new Set(catalog.deletionProjects());
  if(viewedProject)projects.add(viewedProject);
  for(const projectId of projects){try{
   const before=JSON.stringify(catalog.list(projectId));
   await pullPhotos(projectId);
   if(viewedProject===projectId&&before!==JSON.stringify(catalog.list(projectId)))await refreshProjectAttachments();
  }catch(error){console.warn('Sinhronizacija fotografij ni uspela:',error);}}
 };
 window.addEventListener('online',()=>{void syncPhotoProjects();});
 window.setInterval(()=>{void syncPhotoProjects();},30000);
 void syncPhotoProjects();
 window.zagPreviewPhotoLoad=async id=>{const f=catalog.get(id);return f?{...f,blob:(await photos.load(id)).blob}:null;};
 window.zagPreviewPhotoTransfer=(from,to)=>{
 const task=photoTail.then(()=>moveDraftAttachments(catalog,photos.load,(metadata,blob)=>photos.save(to,new File([blob],metadata.name,{type:metadata.type}),metadata.id),from,to));
 attachmentVersion++;photoTail=task.then(()=>{photoError=null;},error=>{photoError=error;});return task;
 };
 window.zagPreviewPhotoRemove=async id=>{
 const entry=catalog.get(id);if(!entry||!confirm('Odstranim testno fotografijo iz projekta?'))return;
 const task=photoTail.then(async()=>{await catalog.markDeleted(id);await photos.report();try{if(navigator.onLine)await photos.markDeleted(entry.projectId,id,catalog);}catch{toast('Izbris shranjen lokalno; sinhronizacija čaka.');}renderStatus();await refreshProjectAttachments();});
 attachmentVersion++;photoTail=task.then(()=>{photoError=null;},error=>{photoError=error;toast('Izbris ni dokončan.');});return task;
 };
 notifications=await connectProfileNotifications(identity.userId,input.value,bridge,identity);
 window.zagPreviewFlush=async()=>{await saveTail;if(saveBlocked)throw saveBlocked;await photoTail;await pullTail;if(photoError)throw photoError;await catalog.flush();await bridge.flush();await notifications?.flush();await remembered.flush();};
 protectSaves({conflict:()=>!!bridge.conflictDraft,onFailure:()=>{syncLabel='Ni shranjeno na napravi';renderStatus();notice.hidden=true;}});
 if(googleBuild?.kind==='isolated'){
  const updateGuard=createUpdateGuard({
   canFreeze:()=>ready&&!gate.open&&!dirty&&!saveBlocked&&!bridge.conflictDraft&&page!=='project-measurements'&&
    !document.querySelector('#overlay, dialog[open]:not([data-update-overlay]), #editor, #docForm, #expenseForm, #project-photo-viewer, #zg-compose:not([hidden])'),
   version:()=>localVersion+'/'+attachmentVersion,
   cover:()=>desktopUpdateOverlay(document),flush:()=>window.zagPreviewFlush(),
  });
  window.zagPrepareDesktopUpdate=()=>updateGuard.prepare();
  window.zagReleaseDesktopUpdate=()=>updateGuard.release();
  window.zagReadyDesktopUpdate=()=>updateGuard.ready();
 }
 mountConnectionCheck(identity,()=>bridge.data);
 void photos.drain().catch(()=>{});
 mountDesktopGoogle(identity,mobileIntegrationPreview?mobileMailbox(googleBuild,identity):window.zagGoogleServices);
 if(!mobileIntegrationPreview&&googleBuild?.kind==='isolated'){
  const users=desktopUserAdmin({...identity,isolated:true});
  const mountUsers=()=>window.kamenUsers.mount(document.getElementById('zag-users-slot'),{owner:identity.userId,...users});
  new MutationObserver(mountUsers).observe(document.getElementById('app'),{childList:true});
  mountUsers();
 }
 const foot=document.querySelector('.sidefoot');
 const account=document.createElement('p');account.textContent=email;
 const logout=document.createElement('button');logout.className='btn';logout.textContent='Odjavi se';
 const change=document.createElement('button');change.className='btn';change.textContent='Zamenjaj račun';
 change.dataset.sessionAction='switch';
 change.onclick=()=>leave(true);
 logout.onclick=()=>leave(false);
 async function leave(switching){
  if(logout.disabled)return;
  if(switching&&(dirty||document.querySelector('#editor,#docForm,#expenseForm,#zg-compose:not([hidden])'))&&
     !confirm('Zamenjam račun? Nedokončani vnosi v odprtem obrazcu se lahko izgubijo.'))return;
  change.disabled=logout.disabled=true;
  const blocker=document.createElement('dialog');blocker.textContent='Shranjujem in zaključujem sejo …';blocker.oncancel=e=>e.preventDefault();document.body.append(blocker);blocker.showModal();
  let reminderWarning=false;
  try{
   await window.zagPreviewFlush();
   try{await notifications?.disableForLogout?.();}catch{reminderWarning=true;}
   if(!switching){
    await remembered.forget();
    forgetOfflineAccess(localStorage,identity.userId);
   }
  }
  catch{blocker.remove();change.disabled=logout.disabled=false;toast('Shranjevanje ni uspelo. Seja ostaja odprta.');return;}
  try{await notifications?.close();}catch{reminderWarning=true;}
  if(!switching||!remember)try{await auth.logout();}catch{alert('Lokalna prijava je odstranjena. Strežnik spletne odjave ni potrdil.');}
  if(reminderWarning)alert('Preklica opomnikov ni bilo mogoče potrditi. Preveri sistemska obvestila.');
  location.reload();
 };
 logout.dataset.sessionAction='logout';foot.replaceChildren(account,change,logout);
 render();ready=true;gate.close();notifications?.start();return;
 }session=await createOfflineSession('business-preview-only',input.value);const adapter=await openBusinessAdapter(session,db);db=adapter.data;render();const syncStatus=document.createElement('p');syncStatus.setAttribute('role','status');syncStatus.textContent='TEST – simulirana sinhronizacija';document.body.append(syncStatus);
 let syncStored;
 const standalonePreview=mobileOfflinePreview||new URLSearchParams(location.search).get('preview')==='offline';
 const sync=standalonePreview?null:await openPreviewSyncBridge({session:{async restore(){return syncStored;},async persist(data,baseline,revision){syncStored=structuredClone({data,baseline,revision});},async close(){}},initialData:db,online:()=>navigator.onLine,events:window,onStatus:s=>{syncStatus.textContent='TEST – '+s;}});
 if(sync)window.zagPreviewCloudRead=()=>sync.readSimulatedCloud();
 else syncStatus.textContent='TEST – samo lokalna šifrirana shramba';
 window.zagPreviewSave=async next=>{await adapter.save(next);await sync?.save(next);};const photos=openBusinessPhotos(session);
 for(const id of (db.previewPhotoDeletes||[])){await photos.remove(id);db.previewPhotos=(db.previewPhotos||[]).filter(f=>f.id!==id);}
 if(db.previewPhotoDeletes?.length){db.previewPhotoDeletes=[];await adapter.save(db);}
 window.zagPreviewPhotoSave=async(projectId,files)=>{try{for(const file of Array.from(files||[])){const metadata=await photos.save(projectId,file);db.previewPhotos??=[];db.previewPhotos.push(metadata);await adapter.save(db);}await refreshProjectAttachments();toast('Fotografije šifrirano shranjene.');}catch(error){console.error('Preview photo save failed:',error);toast('Shranjevanje fotografij ni uspelo.');throw error;}};
 window.zagPreviewPhotoRemove=async id=>{if(!confirm('Trajno izbrišem testno fotografijo?'))return;try{db.previewPhotoDeletes=[...new Set([...(db.previewPhotoDeletes||[]),id])];await adapter.save(db);await photos.remove(id);db.previewPhotos=(db.previewPhotos||[]).filter(f=>f.id!==id);db.previewPhotoDeletes=db.previewPhotoDeletes.filter(x=>x!==id);await adapter.save(db);await refreshProjectAttachments();toast('Fotografija izbrisana.');}catch(error){alert('Brisanje ni dokončano. Poskusi ponovno.');}};
 window.zagPreviewPhotoList=async projectId=>Promise.all((db.previewPhotos||[]).filter(f=>f.projectId===projectId).map(async f=>({...f,blob:(await photos.load(f.id)).blob})));
 window.zagPreviewPhotoLoad=async id=>{const f=(db.previewPhotos||[]).find(f=>f.id===id);return f?{...f,blob:(await photos.load(id)).blob}:null;};
 let previewPhotoMove=Promise.resolve();
 window.zagPreviewPhotoTransfer=(from,to)=>previewPhotoMove=previewPhotoMove.then(async()=>{
 for(const item of (db.previewPhotos||[]).filter(f=>f.projectId===from)){
 const {blob}=await photos.load(item.id);
 await photos.save(to,new File([blob],item.name,{type:item.type}),item.id);
 item.projectId=to;
 }
 await adapter.save(db);
 });
 window.zagPreviewFlush=async()=>{await previewPhotoMove;await photos.flush();await adapter.flush();await sync?.flush();};
 protectSaves({prepareRetry:snapshot=>{
  for(const key of ['previewPhotos','previewPhotoDeletes']){
   if(Object.hasOwn(db,key))snapshot[key]=structuredClone(db[key]);else delete snapshot[key];
  }
  return snapshot;
 }});
 mountDesktopGoogle(null);gate.close();}
 catch(error){
 if(error?.deniedUserId)try{forgetOfflineAccess(localStorage,error.deniedUserId);}catch{}
 console.error('Preview unlock failed:',error);if(notifications)await notifications.close().catch(()=>{});if(session)await session.close().catch(()=>{});if(photoSession)await photoSession.close().catch(()=>{});if(catalogSession)await catalogSession.close().catch(()=>{});if(syncSession)await syncSession.close().catch(()=>{});if(remembered)await remembered.close().catch(()=>{});if(auth)await auth.logout().catch(()=>{});
 gate.querySelector('[role=status]').textContent=error?.name==='OperationError'?'Napačno lokalno geslo ali poškodovana shramba.':error.message||'Odklepanje ni uspelo.';}
 finally{for(const field of busyFields)field.disabled=false;input.value='';if(connected)gate.querySelector('[name=loginPassword]').value='';button.disabled=false;}
};
</script></body></html>`);
// Snapshot attachment FileLists before the shared input clears its value.
for(const [marker,guard] of [
 ["async function attachmentList(projectId){","return window.zagPreviewPhotoList?window.zagPreviewPhotoList(projectId):[];"],
 ["async function transferProjectAttachments(fromId,toId){","try{await window.zagPreviewPhotoTransfer?.(fromId,toId);await refreshProjectAttachments();}catch(error){console.error(error);toast('Prenos priponk ni dokončan.');}return;"],
 ["async function getProjectAttachment(fileId){","return window.zagPreviewPhotoLoad?window.zagPreviewPhotoLoad(fileId):null;"],
 ["async function removeProjectAttachment(fileId){","if(window.zagPreviewPhotoRemove)return window.zagPreviewPhotoRemove(fileId);return;"],
 ["async function uploadProjectAttachments(projectId,files){","if(!window.zagPreviewPhotoSave){toast('Testna shramba fotografij ni pripravljena.');return;}return window.zagPreviewPhotoSave(projectId,Array.from(files||[]));"],
 ["async function migrateProjectAttachments(projectId){","toast('Prenos v oblak je v testni različici izključen.');return;"]
]){
 if(!html.includes(marker)){if(marker.includes('migrate'))continue;throw Error('Missing photo hook');}
 html=html.replace(marker,marker+guard);
}
const sources = dependencies.map(([url,relative,name])=>{
 if (!html.includes(url)) throw new Error('Missing expected script: '+url);
 html = html.split(url).join('kamenzagi-dev://local/vendor/'+name);
 return [path.join(__dirname,'node_modules',relative),name];
});
html=html.replace('</head>','<script src="kamenzagi-dev://local/vendor/qrcode.js"></script></head>');
fs.mkdirSync(path.join(out,'vendor'),{recursive:true});
sources.push([path.join(__dirname,'node_modules/html2canvas/dist/html2canvas.min.js'),'html2canvas.js'],
 [path.join(__dirname,'node_modules/jspdf/dist/jspdf.umd.min.js'),'jspdf.js']);
for(const [source,name] of sources) fs.copyFileSync(source,path.join(out,'vendor',name));
for(const name of assets) fs.copyFileSync(path.join(root,name),path.join(out,name));
fs.copyFileSync(path.join(root,'supabase/functions/poslovna-obvestila/rules.js'),path.join(out,'offline-notification-rules.mjs'));
// Escape embedded image markup in inline JS strings to prevent speculative HTML requests.
// The JS runtime still produces the original image tags when rendering actual photos.
html=html.replace(/(<script\b[^>]*>)([\s\S]*?)(<\/script>)/gi,(_all,start,code,end)=>start+code.replace(/<img(?=\s)/gi,()=>String.fromCharCode(92)+'x3cimg')+end);
fs.writeFileSync(path.join(out,'index.html'),html);
const connectedHtml=html.replace('const connected=false;', 'const connected=true;')
 .replace('const googleBuild=null;', 'const googleBuild='+JSON.stringify(record)+';')
 .replace("connect-src 'self'", record.kind==='isolated'?"connect-src 'self' "+backend.origin:"connect-src 'self'")
 .replace('TEST – samo izmišljeni podatki',record.kind==='isolated'?'TEST – ločeno okolje Supabase':'TEST – brez dostopa do poslovnega Supabase');
fs.writeFileSync(path.join(out,'connected-test.html'),connectedHtml);
fs.writeFileSync(path.join(out,'google-build.json'),JSON.stringify(record));
if(record.kind==='default')fs.writeFileSync(path.join(out,'business-entry'),'1');
if(update)fs.writeFileSync(path.join(out,'desktop-update.json'),JSON.stringify(update.config));
console.log('Prepared business previews. No account or test data was accessed.');
}
module.exports={prepare};
if(require.main===module)prepare().catch(error=>{console.error(error.message);process.exitCode=1;});
