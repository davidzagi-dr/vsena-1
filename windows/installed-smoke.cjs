const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { _electron } = require('playwright');

async function run(executablePath) {
  assert.ok(executablePath, 'Pass the installed executable path');
  const resources = path.join(path.dirname(executablePath), 'resources');
  await Promise.all(['app.asar', 'business-preview/connected-test.html', 'business-preview/google-build.json','business-preview/offline-notification-rules.mjs','business-preview/uporabniki.js',
    'business-preview/vendor/supabase.js', 'business-preview/vendor/qrcode.js',
    'business-preview/vendor/html2canvas.js', 'business-preview/vendor/jspdf.js'
  ].map(file => fs.access(path.join(resources, file))));

  const profile = await fs.mkdtemp(path.join(os.tmpdir(), 'kamenzagi-installed-'));
  let app;
  try {
    const launch=flags=>_electron.launch({executablePath,args:[...flags,'--user-data-dir='+profile,
      ...(process.platform==='linux'&&!process.env.DISPLAY?['--ozone-platform=headless','--disable-gpu']:[])]});
    async function checkDefault(reopened=false){
      app=await launch([]);
      const page=await app.firstWindow();
      await page.waitForURL('kamenzagi-dev://local/index.html?preview=offline');
      await page.getByText('TEST – samo izmišljeni podatki',{exact:true}).waitFor();
      const gate=page.locator('dialog[open]');
      await gate.getByRole('heading',{name:'Odkleni testno shrambo',exact:true}).waitFor();
      assert.equal(await page.evaluate(()=>typeof window.zagGoogleDesktop),'undefined');
      const csp=await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content');
      assert.match(csp,/connect-src 'self';/,'Default installer must deny all external network origins');
      const cdp=await app.context().newCDPSession(page);
      await cdp.send('Network.enable');
      await cdp.send('Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:-1,uploadThroughput:-1});
      await page.waitForFunction(()=>!navigator.onLine);
      await gate.locator('input[type=password]').fill('synthetic-preview-password');
      await gate.getByRole('button',{name:'Odkleni',exact:true}).click();
      await gate.waitFor({state:'hidden'});
      assert.equal(await page.evaluate(()=>typeof window.zagPreviewCloudRead),'undefined');
      if(reopened){
        await page.locator('#nav button[onclick="go(\'projects\')"]').click();
        await page.getByText('Synthetic default installer project',{exact:true}).waitFor();
      }else{
        await page.getByRole('button',{name:'Nov projekt',exact:false}).first().click();
        await page.locator('#editor [name=name]').fill('Synthetic default installer project');
        await page.locator('#editor [name=clientName]').fill('Synthetic default installer client');
        await page.getByRole('button',{name:'Shrani projekt',exact:true}).click();
        await page.getByRole('heading',{name:'Synthetic default installer project',exact:true,level:2}).waitFor();
        await page.evaluate(()=>window.zagPreviewFlush());
      }
      await app.close();app=null;
    }
    await checkDefault();
    await checkDefault(true);
    console.log('PASS: double-click startup opens only the offline sample workspace and retains a test project');

    async function openLocked() {
      app = await launch(['--business-cloud-test']);
      const page = await app.firstWindow();
      await page.context().route('https://**/*', route => route.abort());
      await page.waitForURL('kamenzagi-dev://local/connected-test.html');
      const gate = page.locator('dialog[open]').filter({
        has: page.getByRole('button', { name: 'Prijava z Google', exact: true })
      });
      // The shared HTML also has "Prijava z Google računom". Waiting for that
      // earlier button did not establish that the desktop gate had mounted.
      await gate.waitFor({ state: 'visible', timeout: 20000 });
      assert.equal(await page.locator('dialog[open]').count(), 1);
      assert.equal(await gate.evaluate(node => node.matches(':modal')), true);
      assert.equal(await page.evaluate(() => typeof window.zagPreviewSave), 'undefined');
      return { page, gate };
    }

    const { page, gate } = await openLocked();
    if(process.platform==='win32'){
      // The installed, locked test profile has no schedule. No OS calls or
      // credentials are needed to verify the preload and main-process IPC.
      const capabilities=await page.evaluate(async()=>({
        supported:window.zagDesktopNotifications.closedSupported,
        cutoff:await window.zagDesktopNotifications.cutoff(),
        plan:typeof window.zagPlanExit,
        confirm:typeof window.zagConfirmExit,
      }));
      assert.equal(capabilities.supported,true);
      assert.ok(Number.isSafeInteger(capabilities.cutoff));
      assert.equal(capabilities.plan,'undefined');
      assert.equal(capabilities.confirm,'undefined');
      console.log('PASS: installed reminder IPC and locked profile isolation');
    }
    const csp=await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content');
    assert.match(csp,/connect-src 'self';/,'Default installer must deny all external network origins');
    await assert.rejects(page.evaluate(()=>window.zagGoogleServices.request('drive-backup',{action:'status'},'fixture-only')),/ločen razvojni paket/);
    await page.keyboard.press('Escape');
    assert.equal(await gate.evaluate(node => node.matches(':modal')), true,
      'Escape must not dismiss the locked login screen');
    await gate.locator('[name=email]').fill('installer-fixture@example.invalid');
    await gate.locator('[name=vault]').fill('installer-fixture-password');
    await gate.getByRole('button', { name: 'Odpri brez interneta', exact: true }).click();
    await gate.getByText('Najprej se prijavi prek spleta.', { exact: true }).waitFor();
    assert.equal(await page.evaluate(() => typeof window.zagPreviewSave), 'undefined');

    // Exercise the installed preload and main-process loopback without
    // opening Google or authenticating to any backend.
    const redirect = await page.evaluate(() => window.zagGoogleDesktop.begin());
    assert.match(redirect, /^http:\/\/127\.0\.0\.1:[0-9]+\/oauth\/callback$/);
    await page.evaluate(() => window.zagGoogleDesktop.cancel());

    await app.close();
    app = null;
    await openLocked();
    console.log('PASS: installed resources, normal startup, modal lock, no offline bypass, local OAuth listener, close and restart');
  } finally {
    await app?.close();
    await fs.rm(profile, { recursive: true, force: true, maxRetries: 5 });
  }
}
run(process.argv[2]).catch(error => { console.error(error); process.exitCode = 1; });
