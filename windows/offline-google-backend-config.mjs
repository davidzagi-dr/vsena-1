const productionOrigin = 'https://hxvwahlwcyztwzomfupy.supabase.co';
const productionPublishableKey = 'sb_publishable_1ce2zfNQrTHfb4ag7dTLlw_nTcCLxJr';

export const productionGoogleBackend = Object.freeze({
  origin: productionOrigin,
  publishableKey: productionPublishableKey,
  storageNamespace: 'production'
});

function plausiblePublicKey(key) {
  if (typeof key !== 'string' || key.length > 4096) return false;
  if (/^sb_publishable_[a-zA-Z0-9_-]+$/.test(key)) return true;
  if (!/^[a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]+$/.test(key)) return false;
  try {
    // This is a key-type filter, not signature validation or authentication.
    const payload = JSON.parse(atob(key.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
    return payload?.role === 'anon';
  } catch {
    return false;
  }
}

// The packaged launch path supplies trustedPolicy. Never source trustedPolicy from user input.
export function resolveDesktopGoogleBackend(config, trustedPolicy = {}) {
  if (config === undefined) {
    if (trustedPolicy.integrationBuild === true) throw Error('Manjka ločen naslov Supabase.');
    return productionGoogleBackend;
  }
  if (trustedPolicy.integrationBuild !== true || !config || typeof config !== 'object') {
    throw Error('Ločena Google povezava je dovoljena samo v integracijskem paketu.');
  }
  const raw = config.origin;
  let url;
  try { if (typeof raw === 'string') url = new URL(raw); } catch { /* Reject below. */ }
  // Reject userinfo, paths, query strings, shorthand/encoded addresses, and normalized aliases.
  if (!url || raw !== url.origin || raw === productionOrigin) {
    throw Error('Neveljaven ločen naslov Supabase.');
  }
  const local = /^http:\/\/127\.0\.0\.1:[1-9][0-9]{0,4}$/.test(raw);
  const staging = /^https:\/\/[a-z0-9]+\.supabase\.co$/.test(raw) &&
    Array.isArray(trustedPolicy.stagingOrigins) && trustedPolicy.stagingOrigins.includes(raw);
  if (!local && !staging) throw Error('Ločen naslov Supabase ni odobren.');
  if (!plausiblePublicKey(config.publishableKey) || config.publishableKey === productionPublishableKey) {
    throw Error('Ločeno okolje mora uporabljati svoj javni ključ Supabase.');
  }
  return Object.freeze({
    origin: raw,
    publishableKey: config.publishableKey,
    storageNamespace: 'integration:' + (local ? 'loopback-' + url.port : url.hostname)
  });
}
