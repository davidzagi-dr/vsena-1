// Run only with a fresh disposable local PostgreSQL database.
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const url = new URL(process.argv[2] ?? 'postgresql://127.0.0.1:5432/zagorc_invoice_regression');
assert.ok(['postgres:', 'postgresql:'].includes(url.protocol));
assert.ok(['127.0.0.1', '[::1]'].includes(url.hostname), 'test database must be on loopback');
assert.equal(url.pathname, '/zagorc_invoice_regression');
assert.equal(url.search, '', 'connection parameter overrides are not allowed');
assert.equal(url.hash, '');
const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('PG')));
Object.assign(env, { PGPASSWORD: process.env.PGPASSWORD, PGOPTIONS: '-c statement_timeout=15000 -c lock_timeout=10000' });
if (!process.env.PGPASSWORD) delete env.PGPASSWORD;
const args = ['-X', '-w', '-qAt', '-v', 'ON_ERROR_STOP=1', '-d', url.href];
const run = (extra, input) => {
  const x = spawnSync('psql', [...args, ...extra], { input, encoding: 'utf8', env, timeout: 20000 });
  if (x.error) throw x.error;
  assert.equal(x.status, 0, x.stderr);
  return x.stdout.trim();
};
run(['-f', fileURLToPath(new URL('./invoice-numbering-fixture.sql', import.meta.url))]);
const users = ['10000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000002'];
const documents = ['race-a', 'race-b'];
function issueSql(index, revision) {
  return "SET request.jwt.claim.sub='" + users[index] + "'; SELECT (public.zagorc_issue_invoice('" + documents[index] +
    "'," + revision + ")->>'revision')::int;";
}
function issueChild(index) {
  return new Promise((resolve, reject) => {
    const child = spawn('psql', [...args, '-c', issueSql(index, 1)], { env });
    let stdout = '', stderr = '';
    child.stdout.on('data', chunk => { stdout += chunk; });
    child.stderr.on('data', chunk => { stderr += chunk; });
    child.on('error', reject);
    child.on('close', status => resolve({ index, status, stdout: stdout.trim(), stderr }));
  });
}
const pair = await Promise.all([issueChild(0), issueChild(1)]);
const winner = pair.find(x => x.status === 0);
const loser = pair.find(x => x.status !== 0);
assert.ok(winner && loser, JSON.stringify(pair));
assert.equal(winner.stdout, '2');
assert.match(loser.stderr, /SYNC_CONFLICT/);
assert.equal(run(['-c', issueSql(loser.index, 2)]), '3');
const numbers = run(['-c', "SELECT doc->>'number' FROM business_data, jsonb_array_elements(data->'invoices') doc WHERE id='zagorc' AND doc->>'id' IN ('race-a','race-b') ORDER BY 1;"]).split('\n');
assert.match(numbers[0], /^1004-\d\d$/);
assert.equal(numbers[1], '1005-' + numbers[0].slice(-2));
console.log('PASS: archive/restore, correction history, approval, previous-year isolation, revision, and parallel issuance/retry.');

const regression = run([], "BEGIN; SET request.jwt.claim.sub='" + users[0] + "';" + 
  "UPDATE business_data SET data=jsonb_set(jsonb_set(data,'{trash}',jsonb_build_array(jsonb_build_object('type','invoices','data',(SELECT d FROM jsonb_array_elements(data->'invoices') d WHERE d->>'number'='" + numbers[1] + "')))),'{invoices}',(SELECT jsonb_agg(d) FROM jsonb_array_elements(data->'invoices') d WHERE d->>'number'<>'" + numbers[1] + "')) WHERE id='zagorc';" +
  "UPDATE business_data SET data=jsonb_set(data,'{trash}','[]') WHERE id='zagorc';" +
  "UPDATE business_data SET data=jsonb_set(data,'{invoices}',data->'invoices'||'[{\"id\":\"after-purge\",\"number\":\"\",\"status\":\"Osnutek\"}]'::jsonb) WHERE id='zagorc';" +
  "SELECT d->>'number' FROM jsonb_array_elements(public.zagorc_issue_invoice('after-purge',3)->'data'->'invoices') d WHERE d->>'id'='after-purge'; ROLLBACK;");
assert.equal(regression, '1006-' + numbers[0].slice(-2), 'a permanently purged issued number was recycled');
console.log('PASS: permanently purged issued numbers are not recycled.');

run([], "BEGIN;" +
  "UPDATE business_data SET data=jsonb_set(data,'{invoices}',(SELECT jsonb_agg(d) FROM jsonb_array_elements(data->'invoices') d WHERE d->>'number'<>'" + numbers[1] + "')) WHERE id='zagorc';" +
  "DO $$ BEGIN UPDATE business_data SET data=jsonb_set(data,'{invoices}',data->'invoices'||jsonb_build_array(jsonb_build_object('id','manual-reuse','number','000" + numbers[1] + "'))) WHERE id='zagorc'; " +
  "RAISE EXCEPTION 'a new document manually reused a reserved number'; EXCEPTION WHEN raise_exception THEN IF SQLERRM <> 'INVOICE_NUMBER_IN_USE' THEN RAISE; END IF; END $$;" +
  "INSERT INTO business_data(id, data, revision) VALUES ('zagorc', '{\"invoices\":[{\"id\":\"not-inserted\",\"number\":\"99999-" + numbers[0].slice(-2) + "\"}],\"trash\":[]}',0) ON CONFLICT DO NOTHING;" +
  "SELECT test_assert(NOT EXISTS(SELECT 1 FROM zagorc_invoice_number_reservations WHERE document_id='not-inserted'), 'skipped upsert must not reserve a number'); ROLLBACK;");
console.log('PASS: manual assignments respect durable reservations, even with zero padding; skipped writes reserve nothing.');
