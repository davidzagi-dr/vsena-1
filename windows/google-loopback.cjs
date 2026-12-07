const http = require('node:http');

async function openGoogleLoopback({timeoutMs = 180000} = {}) {
  let resolve, reject, timer, finished = false;
  const result = new Promise((ok, fail) => { resolve = ok; reject = fail; });
  result.catch(() => {});
  const headers = {'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store','Referrer-Policy':'no-referrer'};
  const server = http.createServer((request, response) => {
    let url;
    try { url = new URL(request.url, redirectTo); } catch { /* Invalid callback. */ }
    const codes = url?.searchParams.getAll('code') || [];
    const errors = url?.searchParams.getAll('error') || [];
    const success = codes.length === 1 && !!codes[0] && errors.length === 0;
    const cancelled = !codes.length && errors.length === 1 && !!errors[0];
    if (finished || request.method !== 'GET' || request.headers.host !== new URL(redirectTo).host ||
        url?.origin + url?.pathname !== redirectTo || (!success && !cancelled)) {
      response.writeHead(400, headers).end('Neveljaven odgovor.');
      return;
    }
    response.writeHead(200, headers).end(cancelled ? 'Prijava je preklicana. Vrni se v kamenZAGI.' : 'Odgovor prejet. Vrni se v kamenZAGI.');
    finish(cancelled ? Error('Google prijava preklicana.') : null, codes[0]);
  });
  function finish(error, code) {
    if (finished) return;
    finished = true;
    clearTimeout(timer);
    server.close();
    if (error) reject(error); else resolve(code);
  }
  await new Promise((ready, fail) => {
    server.once('error', fail);
    server.listen(0, '127.0.0.1', ready);
  });
  const redirectTo = 'http://127.0.0.1:' + server.address().port + '/oauth/callback';
  timer = setTimeout(() => finish(Error('Google prijava je potekla.')), timeoutMs);
  return {redirectTo, result, close: () => finish(Error('Google prijava preklicana.'))};
}
module.exports = {openGoogleLoopback};
