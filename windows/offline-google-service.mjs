// Bind every request and its response to the account that unlocked this window.
export function createGoogleService({client, userId, request, online = () => navigator.onLine}) {
  async function session() {
    const {data, error} = await client.auth.getSession();
    const current = data?.session;
    if (error || !current?.access_token || current.user?.id !== userId) throw Error('Prijava se je spremenila.');
    return current;
  }
  return async (service, body) => {
    if (!online()) throw Error('Za Google storitve je potrebna internetna povezava.');
    const current = await session();
    const approval = await client.from('app_users').select('user_id').eq('user_id',userId).maybeSingle();
    if (approval.error || approval.data?.user_id !== userId) throw Error('Uporabnik ni odobren.');
    await session();
    const result = await request(service, body, current.access_token);
    await session();
    return result;
  };
}
