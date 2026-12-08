// Security boundary for the isolated mobile login. The eventual native adapter
// must use an OS-verified HTTPS app link and the system browser, not a WebView.
export const callbackPath = '/oauth/mobile/callback';
const TIMEOUT = 4 * 60 * 1000;
const STATE = /^[a-f0-9]{64}$/;
const CHALLENGE = /^[A-Za-z0-9_-]{43}$/;
const CODE = /^[A-Za-z0-9_-]{8,256}$/;
const noAuth = 'Mobilne Google prijave ni mogoče začeti.';
const cancelled = 'Mobilna Google prijava je bila prekinjena.';

function exactOrigin(value) {
 const u = new URL(value);
 if (u.protocol !== 'https:' || u.origin !== value || u.port ||
     !/^(?:[a-z][a-z0-9-]*\.)+[a-z][a-z-]+$/.test(u.hostname) ||
     /(?:^|\.)(?:localhost|local|internal|onion)$/.test(u.hostname)) throw Error(noAuth);
 return u.origin;
}
export const validateMobileCallbackOrigin = exactOrigin;

function parseURL(value) {
 if (typeof value !== 'string' || value.length > 4096 ||
     /[\s\\]/.test(value) || !value.startsWith('https://') || value.includes('#')) return null;
 try {
  const u = new URL(value);
  return u.username || u.password ? null : u;
 } catch { return null; }
}
function randomState() {
 return Array.from(crypto.getRandomValues(new Uint8Array(32)), byte=>byte.toString(16).padStart(2,'0')).join('');
}
function queryExactly(url, expected, optional = []) {
 const keys = [...url.searchParams.keys()];
 return new Set(keys).size === keys.length &&
  expected.every(key=>keys.includes(key)) && keys.every(key=>expected.includes(key)||optional.includes(key));
}

export function createMobileOAuthHandoff({callbackOrigin, authOrigin, openExternal, now=Date.now, state=randomState}) {
 const callback = exactOrigin(callbackOrigin), authority = exactOrigin(authOrigin);
 if (callback === authority || typeof openExternal !== 'function') throw Error(noAuth);
 let pending = null;
 function finish(operation, error, code) {
  if (pending !== operation) return false;
  pending = null;
  clearTimeout(operation.timer);
  if (error) operation.reject(error); else operation.resolve(code);
  return true;
 }
 function receive(href) {
  const operation = pending;
  if (!operation?.armed) return false;
  if (now() >= operation.deadline) {
   finish(operation, Error(cancelled));
   return false;
  }
  const link = parseURL(href);
  if (!link || link.origin !== callback || link.pathname !== callbackPath ||
      !href.startsWith(callback + callbackPath + '?') || link.searchParams.get('kz_state') !== operation.state) return false;
  if (queryExactly(link, ['kz_state','error'], ['error_code','error_description'])) return finish(operation, Error(cancelled));
  const code = link.searchParams.get('code');
  if (!queryExactly(link, ['kz_state','code']) || !CODE.test(code || '')) return false;
  return finish(operation, null, code);
 }
 function begin(createAuthorizationUrl) {
  if (pending) throw Error('Prijava že poteka.');
  const nonce = state();
  if (!STATE.test(nonce)) throw Error(noAuth);
  const redirect = callback + callbackPath + '?kz_state=' + nonce;
  const operation = {state:nonce,armed:false,deadline:now()+TIMEOUT};
  const result = new Promise((resolve,reject)=>Object.assign(operation,{resolve,reject}));
  pending = operation;
  operation.timer = setTimeout(()=>finish(operation,Error(cancelled)),TIMEOUT);
  operation.timer.unref?.();
  void (async()=>{
   try {
    const target = await createAuthorizationUrl(redirect);
    if (pending !== operation) return;
    if (now() >= operation.deadline) { finish(operation,Error(cancelled));return; }
    const u = parseURL(target);
    if (!u || u.origin !== authority || u.pathname !== '/auth/v1/authorize' ||
        !target.startsWith(authority + '/auth/v1/authorize?') ||
        !queryExactly(u,['redirect_to','provider','code_challenge','code_challenge_method'],['prompt','skip_http_redirect']) ||
        u.searchParams.get('redirect_to') !== redirect || u.searchParams.get('provider') !== 'google' ||
        !CHALLENGE.test(u.searchParams.get('code_challenge')) ||
        u.searchParams.get('code_challenge_method')?.toLowerCase() !== 's256' ||
        (u.searchParams.has('prompt') && u.searchParams.get('prompt') !== 'select_account') ||
        (u.searchParams.has('skip_http_redirect') && u.searchParams.get('skip_http_redirect') !== 'true')) throw Error(noAuth);
    operation.armed = true;
    await openExternal(u.href);
   } catch { finish(operation,Error(noAuth)); }
  })();
  return result;
 }
 return {begin,receive,cancel(){if(pending) finish(pending,Error(cancelled));}};
}
