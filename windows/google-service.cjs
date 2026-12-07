// Fixed server functions only. The Edge Functions validate the user's bearer token and permissions.
const origin = 'https://hxvwahlwcyztwzomfupy.supabase.co';
const actions = {
  'gmail-api': new Set(['status','list','read','signature','unreadCount','attachment','send','modify','connect']),
  'drive-backup': new Set(['status'])
};

async function callGoogleService(service, body, accessToken, fetcher = fetch) {
  if (!Object.hasOwn(actions, service) || !actions[service].has(body?.action)) {
    throw Error('Neznano Google dejanje.');
  }
  if (typeof accessToken !== 'string' || !accessToken) throw Error('Najprej se prijavi.');
  const response = await fetcher(origin + '/functions/v1/' + service, {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(60000),
    headers: {Authorization:'Bearer ' + accessToken, 'Content-Type':'application/json'},
    body: JSON.stringify(body)
  });
  const result = await response.json();
  if (!response.ok || result?.ok === false) throw Error(result?.error || 'Google zahteva ni uspela.');
  return result;
}
module.exports = {callGoogleService};
