import test from 'node:test';
import assert from 'node:assert/strict';
import {openRememberedLogin} from './offline-remembered-login.mjs';
import {createDesktopAuth} from './offline-cloud-auth.mjs';
import {offlineStore} from './offline-store.mjs';

test('rotated credentials survive a restart encrypted and logout forgets the account', async () => {
  const storage = new Map();
  const openVault = async (owner, password) => {
    const store = offlineStore({getItem: k => storage.get(k), setItem: (k,v) => storage.set(k,v)},owner,password);
    return {restore:store.load, persist:(data,baseline,revision)=>store.save({data,baseline,revision}), close:store.flush};
  };
  let listener;
  const session = {user:{id:'fixture'},refresh_token:'fixture-refresh-first'};
  const auth = {
    onAuthStateChange(fn){listener=fn;return {data:{subscription:{unsubscribe(){listener=null;}}}};},
    async getSession(){return {data:{session}};}
  };
  const open = password => openRememberedLogin('fixture',password,openVault);
  const first = await open('fixture-local-password');
  await first.follow(auth);
  listener('TOKEN_REFRESHED',{...session, refresh_token:'fixture-refresh-replacement'});
  await first.close();
  assert.ok(!JSON.stringify([...storage]).includes('fixture-refresh'));
  await assert.rejects(open('wrong-local-password'));
  const second = await open('fixture-local-password');
  assert.equal(second.refreshToken,'fixture-refresh-replacement');
  await second.forget();
  await second.close();
  const third = await open('fixture-local-password');
  assert.equal(third.refreshToken,null);
  await third.close();
});

test('resume verifies the server identity and current approval',async()=>{
  for(const [id,approved,ok] of [['u',true,true],['other',true,false],['u',false,false]]){
    let signedOut=false;
    const client={auth:{
      refreshSession:async({refresh_token})=>({error:refresh_token==='fixture'?null:Error()}),
      getUser:async()=>({data:{user:{id}}}),
      signOut:async({scope})=>{assert.equal(scope,'local');signedOut=true;}
    },from:()=>({select(){return this;},eq(){return this;},maybeSingle:async()=>({data:approved?{user_id:id}:null})})};
    const login=createDesktopAuth(()=>client).resume('fixture','u');
    if(ok)assert.equal((await login).userId,'u');
    else await assert.rejects(login);
    assert.equal(signedOut,!ok);
  }
});
