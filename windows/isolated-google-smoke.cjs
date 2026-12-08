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
const user={id:'isolated-user',email:'isolated@example.invalid',aud:'authenticated',role:'authenticated',
  app_metadata:{},user_metadata:{},identities:[],created_at:'2026-12-01T00:00:00Z'};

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
  let app,backend,other,challenge,allowedOrigin,blockedHits=0;
  let exchanged=false,drive=false,gmail=false;
  const unexpected=[];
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
          challenge=url.searchParams.get('code_challenge');
          const target=new URL(url.searchParams.get('redirect_to'));
          assert.equal(target.hostname,'127.0.0.1');
          assert.equal(target.pathname,'/oauth/callback');
          target.searchParams.set('code','isolated-fixture-code');
          res.writeHead(302,{location:target.href}).end();return;
        }
        let raw='';
        for await(const chunk of req)raw+=chunk;
        const body=raw?JSON.parse(raw):null;
        let result;
        if(url.pathname==='/auth/v1/token'){
          assert.equal(req.headers.apikey,KEY);
          assert.equal(body.auth_code,'isolated-fixture-code');
          assert.equal(createHash('sha256').update(body.code_verifier).digest('base64url'),challenge);
          exchanged=true;
          result={access_token:'fixture-access',refresh_token:'fixture-refresh',expires_in:3600,token_type:'bearer',user};
        }else if(url.pathname==='/auth/v1/user')result=user;
        else if(url.pathname==='/auth/v1/logout'){res.writeHead(204).end();return;}
        else if(url.pathname==='/rest/v1/app_users')result=[{user_id:user.id}];
        else if(url.pathname==='/rest/v1/business_data')result={revision:0,data:{projects:[],clients:[],offers:[],invoices:[],calendarTasks:[],shoppingList:[],expenses:[],trash:[]}};
        else if(url.pathname==='/functions/v1/drive-backup'&&body?.action==='status'){
          assert.equal(req.headers.authorization,'Bearer fixture-access');drive=true;result={connected:true,lastSuccessAt:'2026-12-01T01:00:00Z'};
        }else if(url.pathname==='/functions/v1/gmail-api'&&['status','unreadCount'].includes(body?.action)){
          assert.equal(req.headers.authorization,'Bearer fixture-access');gmail=true;
          result={ok:true,connected:true,email:user.email,count:0};
        }else throw Error(req.method+' '+url.pathname);
        res.end(JSON.stringify(result));
      }catch(error){unexpected.push(error.message);res.writeHead(400).end(JSON.stringify({message:'Fixture rejected request'}));}
    });
    other=await listen((_req,res)=>{blockedHits++;res.end('Unexpected cross-origin request');});
    allowedOrigin=backend.origin;
    generate({...env,KAMENZAGI_INTEGRATION_BUILD:'1',KAMENZAGI_ISOLATED_ORIGIN:allowedOrigin,KAMENZAGI_ISOLATED_PUBLIC_KEY:KEY});
    app=await launch({args:['.','--user-data-dir='+profile,...(process.platform==='linux'&&!process.env.DISPLAY?['--disable-gpu']:[])],cwd:__dirname,timeout:20000});
    const page=await app.firstWindow();
    page.setDefaultTimeout(20000);
    await page.getByText('TEST – ločeno okolje Supabase',{exact:true}).waitFor();
    await app.evaluate(({shell},expected)=>{shell.openExternal=async target=>{
      if(new URL(target).origin!==expected)throw Error('Desktop refused unexpected backend.');
      const result=await fetch(target);
      if(!result.ok)throw Error('Fixture callback did not complete.');
    };},allowedOrigin);
    const gate=page.locator('dialog[open]');
    await gate.locator('[name=vault]').fill('synthetic-isolated-vault');
    await gate.getByRole('button',{name:'Prijava z Google',exact:true}).click();
    try { await gate.waitFor({state:'hidden',timeout:8500}); await page.getByRole('button',{name:'Odjavi se',exact:true}).waitFor(); }
    catch(error){throw new Error('Fixture login: '+await gate.textContent()+'; requests: '+unexpected.join(', '),{cause:error});}
    await page.locator('#nav button[onclick*="settings"]').click();
    await page.getByRole('button',{name:'Preveri zadnjo kopijo'}).click();
    await page.getByText(/Zadnja uspešna kopija:.*2026/).waitFor();
    await page.evaluate(()=>window.zagGoogleServices.request('gmail-api',{action:'status'},'fixture-access'));
    const reached=await page.evaluate(url=>fetch(url).then(()=>true,()=>false),other.origin);
    assert.deepEqual({exchanged,drive,gmail,reached,blockedHits,unexpected},
      {exchanged:true,drive:true,gmail:true,reached:false,blockedHits:0,unexpected:[]});
    console.log('PASS: isolated backend, real SDK/PKCE loopback, business load, Gmail and Drive status, blocked second origin');
  }finally{
    if(app){
      const process=app.process();
      const stop=setTimeout(()=>process.kill(),3500);
      try{await app.close();}finally{clearTimeout(stop);}
    }
    await Promise.all([backend,other].filter(Boolean).map(({server})=>new Promise(resolve=>{server.close(resolve);server.closeAllConnections();})));
    await fs.rm(profile,{recursive:true,force:true,maxRetries:5});
    generate(env);
  }
}
run().catch(error=>{console.error(error);process.exitCode=1;});
