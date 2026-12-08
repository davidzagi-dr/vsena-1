const test = require('node:test');
const assert = require('node:assert/strict');
const {callGoogleService} = require('./google-service.cjs');

const gmail = (action, fetcher) => callGoogleService('gmail-api', {action}, 'synthetic-token', fetcher);

test('HTML gateway failure does not expose a server body to the desktop UI', async () => {
  await assert.rejects(gmail('list', async () =>
    new Response('<html>synthetic-proxy-debug-trace</html>', {status:502})),
  {message:'Storitev Google trenutno ni dosegljiva.'});
});

test('missing Edge Function response body cannot make a send appear successful', async () => {
  await assert.rejects(gmail('send', async () => new Response(null,{status:204})),
    {message:'Ni mogoče potrditi, ali je bilo sporočilo poslano. Pred ponovitvijo preveri mapo Poslano.'});
});

test('ambiguous network error never retries a potentially delivered send', async () => {
  let calls = 0;
  await assert.rejects(gmail('send', async () => {
    calls++;
    throw new TypeError('synthetic-internal-network-error');
  }), {message:'Ni mogoče potrditi, ali je bilo sporočilo poslano. Pred ponovitvijo preveri mapo Poslano.'});
  assert.equal(calls,1);
});

test('a structured Edge Function error remains actionable', async () => {
  await assert.rejects(gmail('list', async () =>
    Response.json({ok:false,error:'Gmail ni povezan.'},{status:403})),
  {message:'Gmail ni povezan.'});
});

test('a valid JSON response without a Gmail success marker is rejected', async () => {
  await assert.rejects(gmail('list', async () => Response.json({})),
    {message:'Storitev Google ni vrnila veljavnega odgovora.'});
});
