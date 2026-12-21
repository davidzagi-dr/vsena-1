// Each connected login gets its own guard. A new login is required after denial.
const sessions=new WeakMap();
export function createAccessGuard(client,userId,onDenied){
 const existing=sessions.get(client);
 if(existing){
  if(existing.userId!==userId)throw Error('AUTH_REQUIRED');
  return existing.authorize;
 }
 let locked=false;
 function ensureOpen(){if(locked)throw Error('AUTH_REQUIRED');}
 function deny(){
  if(!locked){locked=true;onDenied?.();}
  throw Error('AUTH_REQUIRED');
 }
 async function authorize(){
  ensureOpen();
  const {data,error}=await client.auth.getUser();
  ensureOpen();
  if(error||!data?.user?.id)throw Error('AUTH_REQUIRED');
  if(data.user.id!==userId)deny();
  const approval=await client.from('app_users').select('user_id').eq('user_id',userId).maybeSingle();
  ensureOpen();
  if(approval.error||(approval.status!==undefined&&approval.status!==200))throw Error('AUTH_REQUIRED');
  if(approval.data===null)deny();
  if(approval.data?.user_id!==userId)throw Error('AUTH_REQUIRED');
 }
 authorize.ensureOpen=ensureOpen;
 sessions.set(client,{userId,authorize});
 return authorize;
}

export function forgetOfflineAccess(storage,userId){
 for(let i=storage.length-1;i>=0;i--){
  const key=storage.key(i);
  if(key?.startsWith('windows-test-user:')&&storage.getItem(key)===userId)storage.removeItem(key);
 }
}

export function lockWorkspace(userId,cleanup){
 const cover=document.createElement('dialog');
 cover.id='access-lock';
 cover.innerHTML='<h2>Dostop je zaklenjen</h2><p>Račun se je spremenil ali ni več odobren. Za nadaljevanje se prijavi prek spleta.</p><button class="btn" disabled>Ponovna prijava</button>';
 cover.oncancel=event=>event.preventDefault();
 const style=document.createElement('style');
 style.textContent='body > :not(#access-lock){display:none!important}';
 document.head.append(style);
 document.body.append(cover);
 cover.showModal();
 const button=cover.querySelector('button');
 button.onclick=()=>location.reload();
 try{forgetOfflineAccess(localStorage,userId);}
 catch{cover.querySelector('p').textContent='Lokalnega dostopa ni bilo mogoče odstraniti. Preveri shrambo naprave.';}
 Promise.resolve().then(cleanup).catch(()=>{
  cover.querySelector('p').textContent='Zaključka seje ni mogoče potrditi. Neshranjene spremembe se lahko izgubijo ob ponovni prijavi.';
 }).finally(()=>{button.disabled=false;});
}
