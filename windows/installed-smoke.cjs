const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { _electron } = require('playwright');

async function run(executablePath) {
  const profile = await fs.mkdtemp(path.join(os.tmpdir(), 'kamenzagi-installed-'));
  let app;
  try {
    app = await _electron.launch({ executablePath, args: ['--user-data-dir=' + profile] });
    const page = await app.firstWindow();
    await page.getByRole('button', { name: 'Prijava z Google' }).waitFor();
    assert.equal(new URL(page.url()).pathname, '/connected-test.html');
    assert.equal(await page.locator('dialog[open]').count(), 1);
    // Exercise both the installed preload and the main-process callback listener.
    const redirect = await page.evaluate(() => window.zagGoogleDesktop.begin());
    assert.match(redirect, /^http:\/\/127\.0\.0\.1:[0-9]+\/oauth\/callback$/);
    await page.evaluate(() => window.zagGoogleDesktop.cancel());
    assert.equal(await page.evaluate(() => typeof window.zagPreviewSave), 'undefined');
  } finally {
    await app?.close();
    await fs.rm(profile, { recursive: true, force: true, maxRetries: 5 });
  }
}
run(process.argv[2]).catch(error => { console.error(error); process.exitCode = 1; });
