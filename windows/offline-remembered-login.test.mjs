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

test('temporary verification outages retry reads only, and still enforce current approval',async()=>{
 for(const approved of [true,false]){
  let renewals=0,identities=0,checks=0,signouts=0;
  const client={auth:{
   refreshSession:async()=>{renewals++;return {};},
   getUser:async()=>++identities===1?{error:{status:503}}:{data:{user:{id:'u'}}},
   signOut:async()=>{signouts++;}
  },from:()=>({select(){return this;},eq(){return this;},maybeSingle:async()=>
   ++checks===1?{status:0,error:{message:'network'}}:{data:approved?{user_id:'u'}:null}})};
  const result=createDesktopAuth(()=>client).resume('synthetic','u');
  if(approved)assert.equal((await result).userId,'u');
  else await assert.rejects(result,/ni odobren/);
  assert.deepEqual([renewals,identities,checks,signouts],[1,2,2,approved?0:1]);
 }
});

test('temporary session failures do not imply expired credentials or trigger another exchange',async()=>{
 for(const status of [429,503,400]){
  let exchanges=0;
  const auth=createDesktopAuth(()=>({auth:{
   refreshSession:async()=>{exchanges++;return {error:{status}};},
   signOut:async()=>{}
  }}));
  await assert.rejects(auth.resume('synthetic','u'),status===400?/potekla/:/trenutno/);
  assert.equal(exchanges,1);
 }
});

test('a failed vault write retries only the latest rotation, never a token after logout',async()=>{
 let listen,stored,fail=false;
 const writes=[];
 const vault={
  restore:async()=>null,close:async()=>{},
  persist:async data=>{
   writes.push(data.refreshToken);
   if(fail){fail=false;throw Error('quota');}
   stored=data.refreshToken;
  }
 };
 const login=await openRememberedLogin('u','fixture',async()=>vault);
 const session=refresh_token=>({user:{id:'u'},refresh_token});
 await login.follow({
  onAuthStateChange(fn){listen=fn;return {data:{subscription:{unsubscribe(){}}}};},
  getSession:async()=>({data:{session:session('first')}})
 });
 fail=true;listen('TOKEN_REFRESHED',session('second'));
 await login.flush();assert.equal(stored,'second');
 fail=true;listen('TOKEN_REFRESHED',session('third'));
 await login.forget();
 listen('TOKEN_REFRESHED',session('stale-after-logout'));
 await login.close();
 assert.equal(stored,null);
 assert.deepEqual(writes,['first','second','second','third',null]);
});
