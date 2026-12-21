const assert = require('node:assert/strict');
const {spawnSync} = require('node:child_process');
const {createHash} = require('node:crypto');
const {once} = require('node:events');
const {createServer} = require('node:http');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const {launch} = require('./smoke-launch.cjs');

const KEY='sb_publishable_fixture';
const users=Object.fromEntries(['a','b','c'].map(id=>[id,{id:'isolated-'+id,email:id+'@example.invalid',
  aud:'authenticated',role:'authenticated',app_metadata:{},user_metadata:{},identities:[],created_at:'2026-12-01T00:00:00Z'}]));
const vault='synthetic-isolated-vault';
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a0ioAAAAASUVORK5CYII=','base64');
const dialog=page=>page.locator('dialog[open]');
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function until(check,label){
  for(let deadline=Date.now()+15000;Date.now()<deadline;){if(check())return;await pause(100);}
  throw Error('Fixture timed out: '+label);
}
function bounded(promise,ms,message){
  let timer;
  return Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error(message)),ms);})])
    .finally(()=>clearTimeout(timer));
}
function terminateTree(child){
  if(process.platform!=='win32'){child.kill('SIGKILL');return;}
  // On Windows a signal to the Electron parent leaves renderer/utility processes
  // alive (including Chromium's IndexedDB process). Stop this fixture PID tree.
  const result=spawnSync('taskkill.exe',['/PID',String(child.pid),'/T','/F'],{encoding:'utf8',timeout:6000,windowsHide:true});
  if(result.error||result.status!==0)throw Error('Could not terminate fixture process tree: '+(result.error?.message||result.stderr));
}
async function interrupt(app){
  const child=app.process();
  if(child.exitCode!==null||child.signalCode!==null)return;
  const exited=once(child,'exit');
  terminateTree(child);
  await bounded(exited,5000,'Electron process did not exit after interruption');
}
async function stopApp(app){
  try{await bounded(app.close(),7000,'Electron did not close normally');}
  catch(error){await interrupt(app);throw error;}
}
const network=new WeakMap();
async function offline(app,page,isOffline){
  if(!network.has(page))network.set(page,await app.context().newCDPSession(page));
  const cdp=network.get(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions',{offline:isOffline,latency:0,downloadThroughput:-1,uploadThroughput:-1});
  await page.waitForFunction(value=>navigator.onLine===!value,isOffline);
}
async function editLocation(page,id,location){
  await page.evaluate(projectId=>openProject(projectId),id);
  await page.getByRole('button',{name:'Uredi projekt',exact:true}).click();
  await page.locator('#editor [name=objectLocation]').fill(location);
  await page.getByRole('button',{name:'Shrani',exact:true}).click();
  await page.evaluate(()=>window.zagPreviewFlush());
}
async function createProject(page,name,location){
  await page.locator('#nav button[onclick="go(\'home\')"]').click();
  await page.getByRole('button',{name:'Nov projekt',exact:false}).first().click();
  await page.locator('#editor [name=name]').fill(name);
  await page.locator('#editor [name=clientName]').fill('Synthetic client '+name);
  await page.locator('#editor [name=objectLocation]').fill(location);
  await page.getByRole('button',{name:'Shrani projekt',exact:true}).click();
  await page.getByRole('heading',{name,level:2,exact:true}).waitFor();
  await page.evaluate(()=>window.zagPreviewFlush());
  return await page.evaluate(title=>db.projects.find(p=>p.name===title).id,name);
}

async function listen(handler) {
  const server=createServer(handler);
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  return {server,origin:'http://127.0.0.1:'+server.address().port};
}
function generate(env) {
  const result=spawnSync(process.execPath,['prepare-business-preview.cjs'],{cwd:__dirname,env,encoding:'utf8'});
  if(result.status!==0) throw Error(result.stderr||'Generator failed.');
}
async function run(){
  const profile=await fs.mkdtemp(path.join(os.tmpdir(),'kamen-isolated-'));
  const env={...process.env};
  for(const name of ['KAMENZAGI_INTEGRATION_BUILD','KAMENZAGI_ISOLATED_ORIGIN',
    'KAMENZAGI_ISOLATED_PUBLIC_KEY','KAMENZAGI_ALLOWED_STAGING_ORIGIN'])delete env[name];
  const profileB=await fs.mkdtemp(path.join(os.tmpdir(),'kamen-isolated-'));
  let app,appB,backend,other,allowedOrigin,blockedHits=0,stage='startup';
  const step=label=>{stage=label;console.log(label);};
  const hardDeadline=setTimeout(()=>{
    console.error('Isolated Electron smoke exceeded 120 seconds during: '+stage);
    for(const instance of [app,appB])if(instance){
      const child=instance.process();
      if(child.exitCode===null&&child.signalCode===null)try{terminateTree(child);}catch(error){console.error(error.message);}
    }
    process.exit(1);
  },120000);
  let drive=false;
  const exchanged=new Set(),gmail=new Set(),approvals=new Set(['a']),codes=new Map(),writes=[],objects=new Map(),unexpected=[];
  let remote={revision:0,data:{projects:[],clients:[],offers:[],invoices:[],calendarTasks:[],shoppingList:[],expenses:[],trash:[]}};
  let loseUploadResponse=true,uploadCalls=0;
  const adminWrites=[];
  const refreshTokens=new Map(),resumed=[];
  const issueFixtureSession=id=>{
   const token='fixture-refresh-'+id+'-'+(refreshTokens.size+resumed.length);
   refreshTokens.set(token,id);
   return {access_token:'fixture-access-'+id,refresh_token:token,expires_in:3600,token_type:'bearer',user:users[id]};
  };
  async function launchProfile(dir,id){
    const instance=await launch({args:['.','--user-data-dir='+dir,...(process.platform==='linux'&&!process.env.DISPLAY?['--disable-gpu']:[])],cwd:__dirname,timeout:20000});
    try{
      const page=await instance.firstWindow();
      await bounded(instance.evaluate(({BrowserWindow})=>{
        BrowserWindow.getAllWindows()[0]?.webContents.setBackgroundThrottling(false);
      }),6000,'Could not configure independent test window');
      page.setDefaultTimeout(20000);
      page.on('pageerror',error=>console.error('Renderer '+id+': '+error.message));
      await page.getByText('TEST – ločeno okolje Supabase',{exact:true}).waitFor();
      await instance.evaluate(({shell},{origin,id})=>{shell.openExternal=async target=>{
        const url=new URL(target);
        if(url.origin!==origin)throw Error('Desktop refused unexpected backend.');
        url.searchParams.set('fixture_identity',id);
        const result=await fetch(url);
        if(!result.ok)throw Error('Fixture callback did not complete.');
      };},{origin:allowedOrigin,id});
      return {instance,page};
    }catch(error){await interrupt(instance).catch(console.error);throw error;}
  }
  async function login(page,id,{remember=false,resume=false}={}){
    const gate=dialog(page);
    await gate.locator('[name=vault]').fill(vault);
    if(remember)await gate.locator('[name=remember]').check();
    if(resume){
      await gate.getByLabel('Profil na napravi').selectOption(users[id].email);
      assert.equal(await gate.locator('[name=vault]').inputValue(),'');
      await gate.locator('[name=vault]').fill(vault);
    }
    await gate.getByRole('button',{name:resume?'Nadaljuj shranjeno prijavo':'Prijava z Google',exact:true}).click();
    try{await gate.waitFor({state:'hidden',timeout:8500});await page.getByText(users[id].email,{exact:true}).waitFor();}
    catch(error){throw new Error('Fixture login: '+await gate.textContent()+'; requests: '+unexpected.join(', '),{cause:error});}
  }
  try {
    backend=await listen(async(req,res)=>{
      const url=new URL(req.url,'http://127.0.0.1');
      res.setHeader('content-type','application/json');
      res.setHeader('access-control-allow-origin','*');
      res.setHeader('access-control-allow-methods','GET,POST,OPTIONS');
      res.setHeader('access-control-allow-headers',req.headers['access-control-request-headers']||'*');
      if(req.method==='OPTIONS'){res.writeHead(204).end();return;}
      try{
        if(url.pathname==='/auth/v1/authorize'){
          const id=url.searchParams.get('fixture_identity');
          assert.ok(users[id]);const code='fixture-code-'+id+'-'+codes.size;
          codes.set(code,{id,challenge:url.searchParams.get('code_challenge')});
          const target=new URL(url.searchParams.get('redirect_to'));
          assert.equal(target.hostname,'127.0.0.1');
          assert.equal(target.pathname,'/oauth/callback');
          target.searchParams.set('code',code);
          res.writeHead(302,{location:target.href}).end();return;
        }
        const parts=[];
        for await(const chunk of req)parts.push(chunk);
        const raw=Buffer.concat(parts);
        const body=raw.length&&String(req.headers['content-type']).includes('json')?JSON.parse(raw):null;
        const id=/^Bearer fixture-access-(a|b)$/.exec(req.headers.authorization||'')?.[1];
        const user=users[id];
        const mustApprove=()=>assert.ok(user&&approvals.has(id),'Synthetic authorization required for '+url.pathname);
        let result;
        if(url.pathname==='/auth/v1/token'){
          assert.equal(req.headers.apikey,KEY);
          if(url.searchParams.get('grant_type')==='refresh_token'){
            const resumedId=refreshTokens.get(body.refresh_token);
            assert.ok(resumedId);
            refreshTokens.delete(body.refresh_token);
            resumed.push(resumedId);
            result=issueFixtureSession(resumedId);
          }else{
            const code=codes.get(body.auth_code);
            assert.ok(code&&!code.used);
            assert.equal(createHash('sha256').update(body.code_verifier).digest('base64url'),code.challenge);
            code.used=true;exchanged.add(code.id);
            result=issueFixtureSession(code.id);
          }
        }else if(url.pathname==='/auth/v1/user'){assert.ok(user);result=user;}
        else if(url.pathname==='/auth/v1/logout'){assert.ok(user);res.writeHead(204).end();return;}
        else if(url.pathname==='/rest/v1/app_users'){
          assert.equal(url.searchParams.get('user_id'),'eq.'+user.id);
          result=approvals.has(id)?[{user_id:user.id}]:[];
        }else if(url.pathname==='/rest/v1/rpc/zagorc_users'||url.pathname==='/rest/v1/rpc/zagorc_approve'){
          mustApprove();
          if(id!=='a'){res.writeHead(403).end(JSON.stringify({message:'Admin required'}));return;}
          if(url.pathname.endsWith('/zagorc_users')){
            result=Object.entries(users).map(([key,user])=>({user_id:user.id,email:user.email,approved:approvals.has(key)}));
          }else{
            const [target]=Object.entries(users).find(([,user])=>user.id===body.target)||[];
            assert.ok(['b','c'].includes(target));
            assert.equal(typeof body.allow_access,'boolean');
            adminWrites.push([target,body.allow_access]);
            if(body.allow_access)approvals.add(target);else approvals.delete(target);
            result=null;
          }
        }else if(url.pathname==='/rest/v1/business_data'){
          mustApprove();assert.equal(url.searchParams.get('id'),'eq.windows-test');result=remote;
        }else if(url.pathname==='/rest/v1/rpc/save_business_data'){
          mustApprove();assert.equal(body.p_id,'windows-test');
          if(body.p_revision!==remote.revision){res.writeHead(409).end(JSON.stringify({message:'SYNC_CONFLICT'}));return;}
          for(const key of ['previewPhotos','previewPhotoDeletes'])assert.ok(!Object.hasOwn(body.p_data,key));
          writes.push(id);remote={revision:remote.revision+1,data:body.p_data};result=remote.revision;
        }else if(url.pathname==='/rest/v1/windows_test_attachment_deletions'){
          mustApprove();assert.equal(req.method,'GET');result=[];
        }else if(url.pathname==='/storage/v1/object/list/windows-test-attachments'){
          mustApprove();result=[...objects.keys()].filter(key=>key.startsWith(body.prefix+'/'))
            .map(key=>({id:key,name:key.split('/')[1],metadata:{mimetype:'image/png'}}));
        }else if(url.pathname.startsWith('/storage/v1/object/info/windows-test-attachments/')){
          mustApprove();const key=url.pathname.split('/windows-test-attachments/')[1];
          assert.equal(req.method,'GET');assert.ok(objects.has(key));
          result={id:key,metadata:objects.get(key).metadata};
        }else if(/^\/storage\/v1\/object\/(authenticated\/)?windows-test-attachments\//.test(url.pathname)){
          mustApprove();const key=url.pathname.split('/windows-test-attachments/')[1];
          if(req.method==='GET'){
            if(!objects.has(key)){res.writeHead(404).end(JSON.stringify({message:'Missing object'}));return;}
            res.writeHead(200,{'content-type':'image/png'}).end(objects.get(key).bytes);return;
          }
          assert.equal(req.method,'POST');uploadCalls++;
          assert.equal(req.headers['x-upsert'],'false');
          assert.ok(!objects.has(key),'Duplicate attachment upload');
          // Exercise the SDK's real multipart encoding, not a local clone of the original fixture.
          const form=await new Response(raw,{headers:{'content-type':req.headers['content-type']}}).formData();
          const bytes=Buffer.from(await form.get('').arrayBuffer());
          const metadata=JSON.parse(form.get('metadata'));
          assert.deepEqual(bytes,png);
          assert.deepEqual(metadata,{originalFilename:'offline-photo.png'});
          objects.set(key,{bytes,metadata});
          if(loseUploadResponse){loseUploadResponse=false;res.writeHead(503).end(JSON.stringify({message:'Response lost after object was stored'}));return;}
          result={Key:'windows-test-attachments/'+key};
        }else if(url.pathname==='/functions/v1/drive-backup'&&body?.action==='status'){
          mustApprove();drive=true;result={connected:true,lastSuccessAt:'2026-12-01T01:00:00Z'};
        }else if(url.pathname==='/functions/v1/gmail-api'&&['status','unreadCount'].includes(body?.action)){
          mustApprove();gmail.add(id);result={ok:true,connected:true,email:user.email,count:0};
        }else throw Error(req.method+' '+url.pathname);
        res.end(JSON.stringify(result));
      }catch(error){unexpected.push(error.message);res.writeHead(400).end(JSON.stringify({message:'Fixture rejected request'}));}
    });
    other=await listen((_req,res)=>{blockedHits++;res.end('Unexpected cross-origin request');});
    allowedOrigin=backend.origin;
    generate({...env,KAMENZAGI_INTEGRATION_BUILD:'1',KAMENZAGI_ISOLATED_ORIGIN:allowedOrigin,KAMENZAGI_ISOLATED_PUBLIC_KEY:KEY});
    const a=await launchProfile(profile,'a');app=a.instance;
    const b=await launchProfile(profileB,'b');appB=b.instance;
    await dialog(a.page).locator('[name=email]').fill(users.b.email);
    await dialog(a.page).locator('[name=vault]').fill(vault);
    await dialog(a.page).getByRole('button',{name:'Prijava z Google',exact:true}).click();
    await dialog(a.page).getByRole('status').filter({hasText:'drug Google račun'}).waitFor();
    assert.equal(await a.page.evaluate(()=>typeof window.zagPreviewSave),'undefined');
    await dialog(a.page).locator('[name=email]').fill('');
    await login(a.page,'a',{remember:true});
    await dialog(b.page).locator('[name=vault]').fill(vault);
    await dialog(b.page).getByRole('button',{name:'Prijava z Google',exact:true}).click();
    await dialog(b.page).getByRole('status').filter({hasText:/odobren/i}).waitFor();
    assert.equal(await b.page.evaluate(()=>typeof window.zagPreviewSave),'undefined');
    step('Managing synthetic approvals through the shared Settings panel');
    await a.page.locator('#nav button[onclick*="settings"]').click();
    const admin=a.page.locator('#zag-users-slot');
    await admin.getByText('a@example.invalid – Administrator',{exact:true}).waitFor();
    assert.equal(await admin.getByRole('button',{name:/a@example\.invalid/}).count(),0);
    await a.page.evaluate(()=>{window.confirm=text=>{
      if(!['Odobri – b@example.invalid?','Odobri – c@example.invalid?','Odvzemi dostop – c@example.invalid?'].includes(text))throw Error('Unexpected request: '+text);
      return true;
    };});
    await admin.getByRole('button',{name:'Odobri – b@example.invalid',exact:true}).click();
    await admin.getByText('b@example.invalid – Odobren',{exact:true}).waitFor();
    await admin.getByRole('button',{name:'Odobri – c@example.invalid',exact:true}).click();
    await admin.getByRole('button',{name:'Odvzemi dostop – c@example.invalid',exact:true}).click();
    await admin.getByText('c@example.invalid – Brez dostopa / čaka na odobritev',{exact:true}).waitFor();
    assert.deepEqual(adminWrites,[['b',true],['c',true],['c',false]]);
    await login(b.page,'b');
    await b.page.locator('#nav button[onclick*="settings"]').click();
    const nonAdmin=b.page.locator('#zag-users-slot');
    await nonAdmin.getByRole('status').filter({hasText:'samo odobrenemu skrbniku'}).waitFor();
    assert.equal(await nonAdmin.getByText(/@example\.invalid/).count(),0);
    assert.deepEqual([...approvals].sort(),['a','b']);
    await a.page.getByRole('button',{name:'Preveri zadnjo kopijo'}).click();
    await a.page.getByText(/Zadnja uspešna kopija:.*2026/).waitFor();
    for(const [id,page] of [['a',a.page],['b',b.page]]){
      const response=await page.evaluate(token=>window.zagGoogleServices.request('gmail-api',{action:'status'},token),'fixture-access-'+id);
      assert.equal(response.email,users[id].email);
    }
    const reached=await a.page.evaluate(url=>fetch(url).then(()=>true,()=>false),other.origin);
    assert.deepEqual({exchanged:[...exchanged],drive,gmail:[...gmail].sort(),reached,blockedHits},
      {exchanged:['a','b'],drive:true,gmail:['a','b'],reached:false,blockedHits:0});
    console.log('PASS: independent approvals, isolated PKCE, account-specific Gmail status, Drive status, blocked second origin');

    step('Protecting local editing during an isolated update preparation');
    await a.page.locator('#nav button[onclick="go(\'home\')"]').click();
    // Reject even an untouched editor; do not make room for a restart by closing it.
    await a.page.getByRole('button',{name:'Nov projekt',exact:false}).first().click();
    const prepareUpdate=()=>app.evaluate(async({BrowserWindow})=>{
      const window=BrowserWindow.getAllWindows()[0];
      globalThis.fixtureUpdateHold=await window.kamenPrepareUpdateForIsolation();
      return globalThis.fixtureUpdateHold.flush();
    });
    await assert.rejects(prepareUpdate(),/Zaključi odprto urejanje/);
    assert.equal(await a.page.locator('#editor').isVisible(),true);
    await a.page.locator('#editor').getByRole('button',{name:'Prekliči',exact:true}).click();
    assert.equal(await prepareUpdate(),true);
    assert.equal(await a.page.evaluate(()=>window.zagReadyDesktopUpdate()),true);
    await a.page.getByRole('dialog',{name:'Priprava na posodobitev'}).waitFor();
    await a.page.keyboard.press('Escape');
    assert.equal(await a.page.getByRole('dialog',{name:'Priprava na posodobitev'}).isVisible(),true);
    assert.equal(await a.page.evaluate(()=>window.zagPrepareDesktopUpdate()),false);
    // A transfer queued after the flush invalidates this handoff. The
    // synthetic draft is empty, so this does not contact any provider.
    await a.page.evaluate(()=>window.zagPreviewPhotoTransfer('draft-update-check','fixture-target'));
    assert.equal(await app.evaluate(()=>globalThis.fixtureUpdateHold.flush()),false);
    await app.evaluate(()=>globalThis.fixtureUpdateHold.release());
    await a.page.getByRole('dialog',{name:'Priprava na posodobitev'}).waitFor({state:'detached'});
    assert.equal(await a.page.evaluate(()=>window.zagReadyDesktopUpdate()),false);
    assert.equal(await a.page.evaluate(()=>Object.values(localStorage).some(x=>x.includes('fixture-refresh-'))),false);
    console.log('PASS: update preflight waits for a durable flush and neither bypasses nor discards the business editor');

    step('Preparing offline project and photo');
    await offline(app,a.page,true);
    const id=await createProject(a.page,'Offline fixture project','Offline location');
    await a.page.getByRole('button',{name:'Fotografije projekta',exact:true}).click();
    await a.page.getByLabel('Dodaj slike ali datoteke',{exact:true}).setInputFiles({name:'offline-photo.png',mimeType:'image/png',buffer:png});
    await a.page.locator('img[alt="offline-photo.png"]').waitFor({state:'attached'}).catch(async error=>{throw new Error((await a.page.locator('.project-attachment-list').textContent())+'; '+await a.page.locator('#toast').allTextContents(),{cause:error});});
    await a.page.evaluate(()=>window.zagPreviewFlush());
    assert.equal(remote.revision,0);
    assert.equal(uploadCalls,0);
    await stopApp(app);app=undefined;

    step('Writing a project from the second profile');
    const idB=await createProject(b.page,'Online fixture project','Online location');
    await until(()=>remote.data.projects.some(p=>p.id===idB),'online device write');
    assert.deepEqual(writes,['b']);

    step('Opening the first profile locally after restart');
    const restored=await launchProfile(profile,'a');app=restored.instance;
    await offline(app,restored.page,true);
    await dialog(restored.page).locator('[name=email]').fill(users.a.email);
    await dialog(restored.page).locator('[name=vault]').fill(vault);
    await dialog(restored.page).getByRole('button',{name:'Odpri brez interneta',exact:true}).click();
    await dialog(restored.page).waitFor({state:'hidden'});
    const photoId=await restored.page.evaluate(async projectId=>{
      const files=await window.zagPreviewPhotoList(projectId);
      return files.length===1&&files[0].name==='offline-photo.png'&&files[0].blob.size>0?files[0].id:null;
    },id);
    assert.ok(photoId);
    assert.equal(await restored.page.evaluate(projectId=>db.projects.some(p=>p.id===projectId),id),true);
    assert.deepEqual(writes,['b']);assert.equal(uploadCalls,0);
    await stopApp(app);app=undefined;

    step('Reconnecting first profile');
    const onlineAgain=await launchProfile(profile,'a');app=onlineAgain.instance;
    const oauthBefore=codes.size;
    await login(onlineAgain.page,'a',{resume:true});
    assert.deepEqual(resumed,['a']);
    assert.equal(codes.size,oauthBefore);
    console.log('PASS: restarting the unlocked profile resumes its encrypted session through refresh without opening Google');
    await until(()=>remote.data.projects.length===2,'reconnect merge');
    await until(()=>objects.size===1,'attachment upload');
    assert.deepEqual(remote.data.projects.map(p=>[p.id,p.objectLocation]).sort(),
      [[id,'Offline location'],[idB,'Online location']].sort());
    await onlineAgain.page.waitForFunction(async projectId=>(await window.zagPreviewPhotoList(projectId)).length===1,id);
    assert.deepEqual([...objects.keys()],[id+'/'+photoId]);
    assert.deepEqual(writes,['b','a']);
    assert.equal(uploadCalls,1);
    assert.deepEqual(unexpected,[]);
    console.log('PASS: offline project and photo survive restart; both devices retain edits; stored upload acknowledged by matching readback');

    step('Reopening the second profile to fetch the attachment');
    await stopApp(appB);appB=undefined;
    const refreshedB=await launchProfile(profileB,'b');appB=refreshedB.instance;
    await login(refreshedB.page,'b');
    const onB=await refreshedB.page.evaluate(async projectId=>{
      const files=await window.zagPreviewPhotoList(projectId);
      return await Promise.all(files.map(async f=>({id:f.id,name:f.name,bytes:[...new Uint8Array(await f.blob.arrayBuffer())]})));
    },id);
    assert.deepEqual(onB,[{id:photoId,name:'offline-photo.png',bytes:[...png]}]);
    step('Editing the same field on both profiles');
    await offline(app,onlineAgain.page,true);
    await editLocation(onlineAgain.page,id,'Offline same-field edit');
    assert.equal(await onlineAgain.page.evaluate(id=>db.projects.find(p=>p.id===id).objectLocation,id),'Offline same-field edit');
    await editLocation(refreshedB.page,id,'Online same-field edit');
    await until(()=>remote.data.projects.find(p=>p.id===id)?.objectLocation==='Online same-field edit','second device field edit');
    step('Reconnecting the conflicting profile');
    await offline(app,onlineAgain.page,false);
    const review=page=>page.getByRole('button',{name:'Preglej konfliktne spremembe',exact:true});
    await review(onlineAgain.page).waitFor().catch(async error=>{throw new Error('Conflict status: '+(await onlineAgain.page.locator('[role=status]').allTextContents()).join(' / ')+'; fixture errors: '+unexpected.join(', '),{cause:error});});
    assert.deepEqual(writes,['b','a','b']);
    // A conflicts review is deliberately not a graceful exit: the desktop close
    // guard may refuse while work is blocked. Simulate a process interruption.
    step('Interrupting the process after the encrypted conflict is recorded');
    await interrupt(app);app=undefined;
    step('Reopening the persisted conflict');
    const conflicted=await launchProfile(profile,'a');app=conflicted.instance;
    await login(conflicted.page,'a');
    await review(conflicted.page).click();
    const conflict=dialog(conflicted.page);
    await conflict.getByRole('heading',{name:'Pregled konfliktnih sprememb'}).waitFor();
    for(const [label,value] of [['Moje neshranjene spremembe','Offline same-field edit'],['Trenutni lokalni podatki','Online same-field edit']]){
      const summary=conflict.getByText(label,{exact:true});await summary.click();
      assert.ok((await summary.locator('..').locator('pre').textContent()).includes(value));
    }
    assert.equal(remote.data.projects.find(p=>p.id===id).objectLocation,'Online same-field edit');
    assert.deepEqual(writes,['b','a','b']);assert.equal(uploadCalls,1);assert.deepEqual(unexpected,[]);
    console.log('PASS: same-field conflict survives restart; both versions available; neither silently overwrote the other');
    step('Confirming the merged project through the review UI');
    await conflicted.page.evaluate(()=>{window.confirm=message=>{
      if(!message.startsWith('Potrdi prikazane podatke?'))throw Error('Unexpected confirmation: '+message);
      return true;
    };});
    await conflict.getByRole('button',{name:'Predogled mojih sprememb'}).click();
    const acceptMerge=conflict.getByRole('button',{name:'Potrdi združene podatke'});
    assert.equal(await acceptMerge.isDisabled(),true);
    await conflict.getByRole('combobox',{name:/Lokacija objekta/}).selectOption('mine');
    await acceptMerge.click();
    await conflict.waitFor({state:'hidden'});
    await until(()=>remote.data.projects.find(p=>p.id===id)?.objectLocation==='Offline same-field edit','explicit resolution');
    assert.equal(remote.data.projects.find(p=>p.id===idB)?.objectLocation,'Online location');
    assert.deepEqual(writes,['b','a','b','a']);assert.equal(uploadCalls,1);assert.deepEqual(unexpected,[]);
    console.log('PASS: second profile received original attachment name and identical bytes; explicitly resolved edit synchronized without losing the other project');
    step('Exercising desktop notification IPC with a synthetic Windows notification surface');
    await app.evaluate(({Notification})=>{
      globalThis.fixtureDesktopNotifications=[];
      Notification.isSupported=()=>true;
      Notification.prototype.show=function(){
        globalThis.fixtureDesktopNotifications.push(this);
        this.emit('show');
      };
      Notification.prototype.close=function(){this.emit('close');};
    });
    const settings=page=>page.locator('#nav button[onclick="go(\'settings\')"]').click();
    await settings(conflicted.page);
    const panel=conflicted.page.locator('#kamen-push-panel');
    await panel.getByRole('button',{name:'Shrani nastavitve obvestil'}).waitFor();
    for(const group of await panel.getByRole('group').all()){
      await group.getByRole('checkbox').uncheck();
    }
    const projects=panel.getByRole('group',{name:'Prihajajoči projekti',exact:true});
    await projects.getByRole('checkbox').check();
    await projects.locator('input[type=time]').fill('00:00');
    await panel.getByRole('button',{name:'Shrani nastavitve obvestil'}).click();
    await panel.getByRole('status').filter({hasText:'Nastavitve obvestil so shranjene.'}).waitFor({timeout:5000}).catch(async error=>{throw new Error('Notification preferences: '+await panel.getByRole('status').textContent(),{cause:error});});
    await panel.getByRole('button',{name:'Vključi namizna obvestila'}).click();
    await panel.getByRole('button',{name:'Prikaži testno obvestilo'}).click();
    await panel.getByRole('status').filter({hasText:'Preveri obvestila na tem računalniku.'}).waitFor();
    assert.equal(await app.evaluate(()=>globalThis.fixtureDesktopNotifications[0].title),'Preizkus obvestil kamenZAGI');
    // Keep the notification deadline update scoped to the isolated UI renderer.
    await conflicted.page.evaluate(projectId=>{
      const date=new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Ljubljana'});
      for(const project of db.projects)project.deadline=project.id===projectId?date:'2000-01-01';
      window.dispatchEvent(new Event('online'));
    },id);
    for(let i=0;i<20&&await app.evaluate(()=>globalThis.fixtureDesktopNotifications.length)<2;i++)await pause(150);
    assert.deepEqual(await app.evaluate(()=>globalThis.fixtureDesktopNotifications.map(n=>[n.title,n.body])),[
      ['Preizkus obvestil kamenZAGI','Odpri zapis v aplikaciji kamenZAGI.'],
      ['Prihajajoči projekt','Odpri zapis v aplikaciji kamenZAGI.'],
    ]);
    await app.evaluate(()=>globalThis.fixtureDesktopNotifications[1].emit('click'));
    await conflicted.page.getByRole('heading',{name:'Offline fixture project',level:2,exact:true}).waitFor();
    await settings(refreshedB.page);
    await refreshedB.page.getByRole('button',{name:'Vključi namizna obvestila'}).waitFor();
    assert.equal(await refreshedB.page.getByRole('button',{name:'Prikaži testno obvestilo'}).count(),0);
    console.log('PASS: desktop IPC opens the right project without revealing its name and leaves the other account disabled');
    step('Closing both profiles normally after resolution');
    await Promise.all([stopApp(app),stopApp(appB)]);app=appB=undefined;
  }catch(error){
    console.error('Isolated fixture failed during '+stage+':',error);
    throw error;
  }finally{
    await Promise.all([app,appB].filter(Boolean).map(interrupt));
    await Promise.all([backend,other].filter(Boolean).map(({server})=>new Promise(resolve=>{server.close(resolve);server.closeAllConnections();})));
    await Promise.all([profile,profileB].map(dir=>fs.rm(dir,{recursive:true,force:true,maxRetries:5})));
    generate(env);
    clearTimeout(hardDeadline);
  }
}
run().catch(error=>{console.error(error);process.exitCode=1;});
