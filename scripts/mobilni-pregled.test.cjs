const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const {chromium} = require('../mobile/node_modules/playwright');
const {build} = require('../mobile/build-preview.cjs');

test('Projektne bližnjice, tipkovnica in širine vseh mobilnih zavihkov', async t => {
  await build();
  const browser = await chromium.launch({executablePath: process.env.KAMENZAGI_CHROMIUM_PATH});
  t.after(() => browser.close());
  const page = await browser.newPage({
    isMobile: true, hasTouch: true, reducedMotion: 'reduce', serviceWorkers: 'block',
    viewport: {width: 320, height: 640}
  });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const root = path.resolve(__dirname, '../mobile/www');
  const origin = 'https://mobile.example.invalid';
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    const file = path.resolve(root, '.' + decodeURIComponent(url.pathname));
    if (url.origin !== origin || !file.startsWith(root + path.sep)) return route.abort();
    return route.fulfill({path:file});
  });
  await page.goto(origin + '/index.html');
  await page.locator('dialog[open] input[type=password]').fill('synthetic-only-123');
  assert.equal(await page.locator('#kamen-intro').count(), 0);
  await page.getByText('Odkleni', {exact:true}).click();
  await page.waitForFunction(() => window.zagPreviewFlush);
  await page.evaluate(() => {
    db.clients = [{id:'xx', name:'Test 1', phone:'+386 40 000 000'}];
    db.projects = [{id:'pp', name:'Stopnice', client:'xx', status:'V izdelavi', objectLocation:'Testna ulica 1, Črnomelj'}];
    db.offers = [{id:'oo', sourceProjectId:'pp', number:'0042-26', items:[], client:'xx'}];
    db.invoices = [{id:'ii', sourceOfferId:'oo', number:'007-26', items:[], client:'xx'}];
    go('projects');
  });
  await page.locator('.project-row').first().press('Enter');
  assert.equal(await page.getByText('Pokliči stranko').getAttribute('href'), 'tel:+38640000000');
  const maps = new URL(await page.getByText('Pot do objekta').getAttribute('href'));
  assert.equal(maps.searchParams.get('destination'), 'Testna ulica 1, Črnomelj');
  await page.getByText('Ponudba 0042-26', {exact:true}).click();
  assert.equal(await page.evaluate(() => window.document.querySelector('#docForm') !== null), true);
  await page.evaluate(() => openProject('pp'));
  await page.getByText('Račun 007-26', {exact:true}).click();
  assert.equal(await page.evaluate(() => docType), 'invoices');
  for (const width of [320,375,430,768]) {
    await page.setViewportSize({width, height:640});
    const issues = await page.evaluate(async () => {
      const bad = [];
      for (const [key] of tabs) {
        go(key);
        await new Promise(resolve => requestAnimationFrame(resolve));
        const root = document.documentElement;
        const buttons = [...document.querySelectorAll('#nav button')].filter(button => button.offsetWidth);
        if (root.scrollWidth > root.clientWidth + 2 || buttons.length !== 4) bad.push(key);
      }
      return bad;
    });
    assert.deepEqual(issues, [], 'Postavitev pri širini ' + width + ' px');
  }
  assert.deepEqual(errors, []);
});
