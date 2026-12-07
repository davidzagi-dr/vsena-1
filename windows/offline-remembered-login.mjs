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
  let subscription;
  function save(token) {
    current = token;
    pending = vault.persist({refreshToken: token}, {}, 0);
    // SDK listeners must return immediately. flush() also reports the failure at close.
    pending.catch(() => {});
    return pending;
  }
  return {
    get refreshToken() { return current; },
    async follow(auth) {
      let events = 0;
      const watch = auth.onAuthStateChange((event, session) => {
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
      if (error || data?.session?.user?.id !== userId || !data.session.refresh_token) {
        throw Error('Seje ni mogoče shraniti.');
      }
      if (!events) await save(data.session.refresh_token);
      await pending;
    },
    flush() { return pending; },
    async forget() {
      subscription?.unsubscribe();
      await save(null);
    },
    async close() {
      subscription?.unsubscribe();
      await vault.close();
    }
  };
}
