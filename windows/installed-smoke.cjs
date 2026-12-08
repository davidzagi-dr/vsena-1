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
    async function openLocked() {
      app = await _electron.launch({ executablePath, args: ['--user-data-dir=' + profile] });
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
