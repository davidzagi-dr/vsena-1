const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const {spawnSync}=require('node:child_process');
const {createServer}=require('node:http');
const {once}=require('node:events');
const {launch} = require('./smoke-launch.cjs');

// The provider and Edge Functions are fixtures. The real renderer, preload, IPC,
// HTTP callback, encrypted local profile, Gmail interface and PDF renderer run normally.
async function installFixtures(app, page, isolatedOrigin) {
  await page.context().route('https://**/*', route => route.abort());
  await app.evaluate(({shell},isolatedOrigin) => {
    const localFetch = globalThis.fetch;
    shell.openExternal = async target => {
      const redirect = new URL(target).searchParams.get('redirect_to');
      const callback = new URL(redirect);
      if (callback.hostname !== '127.0.0.1') throw Error('Expected local callback');
      callback.searchParams.set('code','fixture-code');
      await localFetch(callback);
    };
    globalThis.fixtureSent = [];
    globalThis.fetch = async (target,init) => {
      const url = new URL(target);
      if (url.origin !== isolatedOrigin || init.headers.Authorization !== 'Bearer fixture-access') throw Error('Unexpected request');
      const body = JSON.parse(init.body);
      if (url.pathname === '/functions/v1/drive-backup' && body.action === 'status') {
        return Response.json({connected:true,lastSuccessAt:'2026-12-01T01:00:00Z'});
      }
      if (url.pathname !== '/functions/v1/gmail-api') throw Error('Unexpected service');
      const headers = [{name:'From',value:'fixture@example.invalid'},{name:'To',value:'test@example.invalid'},{name:'Subject',value:'Preizkus pošte'}];
      const message = {id:'m1',labelIds:[body.label || 'INBOX'],headers,snippet:'Sporočilo'};
      switch (body.action) {
        case 'status': return Response.json({ok:true,connected:true,email:'fixture@example.invalid'});
        case 'list': return Response.json({ok:true,messages:[message]});
        case 'unreadCount': return Response.json({ok:true,count:1});
        case 'signature': return Response.json({ok:true,signature:'<b>Testni podpis</b>'});
        case 'read': return Response.json({ok:true,message:{...message,threadId:'t1',payload:{headers,mimeType:'text/html',body:{data:Buffer.from('<p>Vsebina sporočila</p>').toString('base64url')}}}});
        case 'send': globalThis.fixtureSent.push(Buffer.from(body.raw,'base64url').toString());return Response.json({ok:true,id:'test-sent'});
        case 'modify': return Response.json({ok:true});
        default: throw Error('Unexpected action');
      }
    };
  },isolatedOrigin);
  await page.evaluate(isolatedOrigin => {
    const user = {id:'fixture-google',email:'fixture@example.invalid'};
    const session = {user,access_token:'fixture-access',refresh_token:'fixture-refresh'};
    const auth = {
      async signInWithOAuth({options}) {
        const url = new URL('/auth/v1/authorize',isolatedOrigin);
        url.search = new URLSearchParams({provider:'google',redirect_to:options.redirectTo,code_challenge:'a'.repeat(43),code_challenge_method:'s256'});
        return {data:{url:url.href}};
      },
      async exchangeCodeForSession(code){if(code!=='fixture-code')throw Error('Missing callback');return {data:{session}};},
      async refreshSession({refresh_token}){if(refresh_token!==session.refresh_token)throw Error('Invalid saved session');return {data:{session}};},
      async getUser(){return {data:{user}};}, async getSession(){return {data:{session}};},
      onAuthStateChange(){return {data:{subscription:{unsubscribe(){}}}};},async signOut(){return {};}
    };
    const data = {projects:[],clients:[],offers:[{id:'o1',number:'0001-26',items:[{name:'Preizkus',qty:1,price:100}],vat:22}],invoices:[],calendarTasks:[],shoppingList:[],expenses:[]};
    window.supabase.createClient=()=>({auth,from(table){return {
      select(){return this;},eq(_key,id){if(id!==(table==='app_users'?user.id:'windows-test'))throw Error('Unexpected account');return this;},
      async maybeSingle(){return {data:{user_id:user.id}};},async single(){return {data:{data,revision:0}};}
    };}});
    window.fixtureConfirm = [];
    window.confirm = text => { window.fixtureConfirm.push(text); return text === 'Pošljem sporočilo na test@example.invalid?'; };
  },isolatedOrigin);
}

async function run() {
  const profile = await fs.mkdtemp(path.join(os.tmpdir(),'kamen-google-test-'));
  let app,hits=0;
  const server=createServer((_req,res)=>{hits++;res.writeHead(500).end('Unexpected fixture request');});
  const env={...process.env};
  for(const name of ['KAMENZAGI_INTEGRATION_BUILD','KAMENZAGI_ISOLATED_ORIGIN','KAMENZAGI_ISOLATED_PUBLIC_KEY','KAMENZAGI_ALLOWED_STAGING_ORIGIN'])delete env[name];
  function generate(extra={}){
    const result=spawnSync(process.execPath,['prepare-business-preview.cjs'],{cwd:__dirname,env:{...env,...extra},encoding:'utf8'});
    if(result.status!==0)throw Error(result.stderr||'Generator failed.');
  }
  try {
    server.listen(0,'127.0.0.1');await once(server,'listening');
    const isolatedOrigin='http://127.0.0.1:'+server.address().port;
    generate({KAMENZAGI_INTEGRATION_BUILD:'1',KAMENZAGI_ISOLATED_ORIGIN:isolatedOrigin,KAMENZAGI_ISOLATED_PUBLIC_KEY:'sb_publishable_gmail_fixture'});
    async function open() {
      app = await launch({args:['.','--user-data-dir='+profile],cwd:__dirname});
      const page = await app.firstWindow();
      page.setDefaultTimeout(15000);
      await page.locator('dialog[open]').getByRole('button',{name:'Prijava z Google',exact:true}).waitFor();
      await installFixtures(app,page,isolatedOrigin);
      return page;
    }
    let page = await open();
    await page.locator('[name=vault]').fill('fixture-vault-password');
    await page.locator('[name=remember]').check();
    await page.getByRole('button',{name:'Prijava z Google'}).click();
    await page.getByRole('button',{name:'Odjavi se',exact:true}).waitFor();
    await page.locator('#nav button[onclick*="gmail"]').click();
    for(const folder of ['SENT','DRAFT','TRASH','INBOX']){
      await page.locator('[data-zg-label="'+folder+'"]').click();
      await page.locator('#zg-messages').getByText('Preizkus pošte',{exact:true}).waitFor();
    }
    await page.locator('#zg-search').fill('Preizkus');
    await page.locator('#zg-messages').getByText('Preizkus pošte',{exact:true}).click();
    await page.frameLocator('iframe[title="Oblikovano e-poštno sporočilo"]').getByText('Vsebina sporočila').waitFor();
    await page.getByRole('button',{name:'Odgovori',exact:true}).click();
    const compose = page.locator('#zg-compose');
    await compose.locator('input[type=email]').fill('test@example.invalid');
    await compose.locator('textarea').fill('Preizkus s PDF prilogo');
    await compose.locator('#zg-signature-preview iframe').waitFor();
    const send = compose.getByRole('button',{name:'Pošlji',exact:true});
    const undo = page.getByRole('button',{name:'Razveljavi',exact:true});
    // Isolate grace-period behavior from PDF rendering; both must still pass.
    await send.click();
    try { await undo.click(); }
    catch(error) {
      const details=await page.evaluate(()=>({recipient:mailState.recipient,
        signature:zgSignatureReady,toast:document.getElementById('toast').textContent,confirm:window.fixtureConfirm}));
      throw new Error('Cancel-send fixture did not reach countdown: '+JSON.stringify(details),{cause:error});
    }
    assert.equal(await app.evaluate(()=>globalThis.fixtureSent.length),0);
    assert.equal(await compose.locator('textarea').inputValue(),'Preizkus s PDF prilogo');
    await compose.getByRole('button',{name:/Ponudbe/}).click();
    await compose.locator('[data-doc-id=o1]').click();
    await compose.locator('#zg-file-names').getByText(/Ponudba 0001-26\.pdf/).waitFor();
    await send.click();
    try {
      await undo.waitFor({ timeout: 35000 });
    } catch (error) {
      throw new Error('PDF preparation did not reach the Gmail countdown; toast: ' +
        await page.locator('#toast').textContent(), { cause: error });
    }
    await page.waitForFunction(()=>!document.querySelector('#zg-compose')||document.querySelector('#zg-compose').hidden,null,{timeout:35000});
    const message = await app.evaluate(()=>globalThis.fixtureSent[0]);
    assert.match(message,/Content-Type: application\/pdf/);
    const attachment=message.match(/Content-Type: application\/pdf[^\r\n]*\r\nContent-Disposition: attachment;[^\r\n]+\r\nContent-Transfer-Encoding: base64\r\n\r\n([a-zA-Z0-9+/=\r\n]+)/);
    assert.ok(attachment);
    const pdf=Buffer.from(attachment[1],'base64');
    assert.equal(pdf.subarray(0,5).toString(),'%PDF-');
    assert.ok(pdf.length>1000);
    await page.locator('#nav button[onclick*="settings"]').click();
    await page.getByRole('button',{name:'Preveri zadnjo kopijo'}).click();
    await page.getByText(/Zadnja uspešna kopija:.*2026/).waitFor();
    await app.close(); app=null;
    page = await open();
    await page.locator('dialog [name=email]').fill('fixture@example.invalid');
    await page.locator('[name=vault]').fill('fixture-vault-password');
    await page.getByRole('button',{name:'Nadaljuj shranjeno prijavo'}).click();
    await page.getByRole('button',{name:'Odjavi se',exact:true}).click();
    await page.getByRole('button',{name:'Nadaljuj shranjeno prijavo'}).waitFor();
    await installFixtures(app,page,isolatedOrigin);
    await page.locator('dialog [name=email]').fill('fixture@example.invalid');
    await page.locator('[name=vault]').fill('fixture-vault-password');
    await page.getByRole('button',{name:'Nadaljuj shranjeno prijavo'}).click();
    await page.getByText('Na tej napravi ni shranjene prijave.').waitFor();
    await page.locator('[name=vault]').fill('fixture-vault-password');
    await page.getByRole('button',{name:'Odpri brez interneta'}).click();
    await page.getByText('Najprej se prijavi prek spleta.').waitFor();
    assert.equal(hits,0,'Fixture never contacts a backend');
    console.log('PASS: Google callback, shared mailbox, PDF attachment, undo send, Drive status, encrypted resume and logout');
  } finally {
    await app?.close();
    await new Promise(resolve=>{server.close(resolve);server.closeAllConnections();});
    await fs.rm(profile,{recursive:true,force:true,maxRetries:5});
    generate();
  }
}
run().catch(error=>{console.error(error);process.exitCode=1;});
