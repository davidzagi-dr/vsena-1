const assert=require('node:assert/strict');
const test=require('node:test');
const {mailboxExternalUrl}=require('./mail-external-link.cjs');
test('native handoff accepts formatted HTTPS provider links unchanged',()=>{
 const url='https://www.primerjam.si/odgovori?fixture=mail-only#reply';
 assert.equal(mailboxExternalUrl(url),url);
});
test('native handoff refuses filesystem, non-HTTPS, userinfo, local IPs and custom schemes',()=>{
 for(const bad of [
  'file:///tmp/fixture','ms-settings:','javascript:alert(1)','mailto:test@example.invalid','http://example.invalid/',
  'https://localhost/','https://mail.localhost/','https://service.internal/','https://127.1/','https://[::1]/',
  'https://192.168.10.1/','https://www.primerjam.si@evil.invalid/','https://example.invalid:444/','https://example.invalid./',
  'https://example.invalid/fixture\\bad','https://example.invalid/\n','//example.invalid/','https://example.invalid/'+('a'.repeat(4096)),
 ])assert.throws(()=>mailboxExternalUrl(bad),undefined,bad);
});
