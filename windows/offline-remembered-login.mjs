import {createOfflineSession} from './offline-session.mjs';

// The vault holds only this user's rotating refresh token. Approval is checked online on resume.
export async function openRememberedLogin(userId, password, openVault = createOfflineSession) {
  const vault = await openVault('desktop-login:' + userId, password);
  let current;
  try {
    current = (await vault.restore())?.data?.refreshToken || null;
  } catch (error) {
    await vault.close();
    throw error;
  }

  let pending = Promise.resolve();
  let subscription, generation=0;
  function detach(){
    generation++;
    subscription?.unsubscribe();
    subscription=undefined;
  }
  function save(token) {
    current = token;
    pending = vault.persist({refreshToken: token}, {}, 0);
    // SDK listeners must return immediately. flush() also reports the failure at close.
    pending.catch(() => {});
    return pending;
  }
  async function flush() {
    // A previous write may finish after a rotation or logout. Never restore an
    // older credential and never acknowledge a write while a newer one is queued.
    let retried=false;
    for(;;){
      const writing=pending;
      try{await writing;}
      catch(error){
        if(writing!==pending)continue;
        if(retried)throw error;
        retried=true;save(current);continue;
      }
      if(writing===pending)return;
    }
  }
  return {
    get refreshToken() { return current; },
    async follow(auth) {
      detach();
      const watching=generation;
      let events = 0;
      const watch = auth.onAuthStateChange((event, session) => {
        if(watching!==generation)return;
        if (event === 'SIGNED_OUT' || (session && session.user?.id !== userId)) {
          events++;
          save(null);
        } else if (['SIGNED_IN', 'TOKEN_REFRESHED'].includes(event) && session?.refresh_token) {
          events++;
          save(session.refresh_token);
        }
      });
      subscription = watch.data.subscription;
      const {data, error} = await auth.getSession();
      if (watching!==generation || error || data?.session?.user?.id !== userId || !data.session.refresh_token) {
        throw Error('Seje ni mogoče shraniti.');
      }
      if (!events) save(data.session.refresh_token);
      await flush();
      if(!current)throw Error('Prijava se je spremenila.');
    },
    flush,
    async forget() {
      detach();
      save(null);
      await flush();
    },
    async close() {
      detach();
      try{await flush();}finally{await vault.close();}
    }
  };
}
