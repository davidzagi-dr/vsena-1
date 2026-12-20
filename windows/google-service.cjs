// Fixed server functions only. The Edge Functions validate the user's bearer token and permissions.
const defaultOrigin = 'https://hxvwahlwcyztwzomfupy.supabase.co';
const actions = {
  'gmail-api': new Set(['status','list','read','signature','unreadCount','attachment','send','modify','connect']),
  'drive-backup': new Set(['status','restore-trial'])
};

async function callGoogleService(service, body, accessToken, fetcher = fetch, origin = defaultOrigin) {
  if (!Object.hasOwn(actions, service) || !actions[service].has(body?.action)) {
    throw Error('Neznano Google dejanje.');
  }
  if (typeof accessToken !== 'string' || !accessToken) throw Error('Najprej se prijavi.');
  const sending = service === 'gmail-api' && body.action === 'send';
  const unavailable = 'Storitev Google trenutno ni dosegljiva.';
  const invalid = 'Storitev Google ni vrnila veljavnega odgovora.';
  const unknownSend = 'Ni mogoče potrditi, ali je bilo sporočilo poslano. Pred ponovitvijo preveri mapo Poslano.';
  const options = {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(60000),
    headers: {Authorization:'Bearer ' + accessToken, 'Content-Type':'application/json'},
    body: JSON.stringify(body)
  };
  let response;
  try {
    response = await fetcher(origin + '/functions/v1/' + service, options);
  } catch {
    throw Error(sending ? unknownSend : unavailable);
  }
  let result;
  try {
    result = await response.json();
  } catch {
    // Do not surface response fragments that JSON parser messages can contain.
  }
  if (sending && response.status >= 500) throw Error(unknownSend);
  if (!response.ok || result?.ok === false) {
    throw Error(typeof result?.error === 'string' && result.error ? result.error :
      response.status >= 500 ? unavailable : 'Google zahteva ni uspela.');
  }
  if (!result || typeof result !== 'object' || Array.isArray(result) ||
      (service === 'gmail-api' && result.ok !== true)) {
    throw Error(sending ? unknownSend : invalid);
  }
  return result;
}
module.exports = {callGoogleService};
