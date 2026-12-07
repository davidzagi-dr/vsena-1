import {bindCloudLogin} from './offline-cloud-login-view.mjs';
import {createOfflineSession} from './offline-session.mjs';
import {createDesktopAuth} from './offline-cloud-auth.mjs';
import {openAuthenticatedEditor} from './offline-authenticated-editor.mjs';
import {renderCloudOverview} from './offline-cloud-view.mjs';
import {bindSyncStatus} from './offline-sync-status.mjs';
const get=id=>document.getElementById(id);
if(new URLSearchParams(location.search).get('workspace')!=='windows-test'){
 const controller=bindCloudLogin({createClient:window.supabase.createClient,form:get('login'),email:get('email'),password:get('password'),status:get('status'),root:get('overview'),refresh:get('refresh'),openSession:async userId=>{const input=get('vault');try{return await createOfflineSession('cloud-read:'+userId,input.value);}finally{input.value='';}}});
 get('logout').addEventListener('click',()=>controller.logout().catch(()=>{get('status').textContent='Odjava ni uspela.';}));
}else{
 const auth=createDesktopAuth(window.supabase.createClient);
 const status=get('status'),show=bindSyncStatus(status),form=get('login'),root=get('overview');
 document.querySelector('body > p').textContent='TEST – zapisovanje samo v windows-test.';
 const add=document.createElement('button');add.textContent='Dodaj testni projekt';add.disabled=true;root.before(add);
 let editor,session,busy=false;
 window.zagPreviewFlush=async()=>{if(busy)throw Error('Počakaj na zaključek opravila.');await editor?.flush();};
 const draw=()=>{if(editor){renderCloudOverview(root,editor.data);add.disabled=busy||!editor.data;}};
 form.addEventListener('submit',async e=>{e.preventDefault();if(busy||editor)return;busy=true;try{
 const identity=await auth.login(get('email').value,get('password').value);
 session=await createOfflineSession('windows-test:'+identity.userId,get('vault').value);
 editor=await openAuthenticatedEditor({...identity,workspaceId:'windows-test',session,online:()=>navigator.onLine,events:window,onStatus:s=>{show(s);draw();}});
 form.hidden=true;await editor.start();
 }catch{try{await editor?.close();if(!editor)await session?.close();}catch{}editor=null;session=null;await auth.logout();form.hidden=false;status.textContent='Prijava ali odklepanje ni uspelo.';}finally{get('password').value='';get('vault').value='';busy=false;draw();}});
 add.addEventListener('click',async()=>{if(busy||!editor?.data)return;busy=true;add.disabled=true;try{const data=editor.data;data.projects=[...(data.projects??[]),{id:crypto.randomUUID(),name:'TEST – Windows projekt'}];await editor.save(data);}catch{status.textContent='Shranjevanje ni uspelo.';}finally{busy=false;draw();}});
 get('logout').addEventListener('click',async()=>{if(busy)return;busy=true;add.disabled=true;try{await editor?.close();editor=null;session=null;await auth.logout();root.replaceChildren();form.hidden=false;status.textContent='Odjavljeni';}catch{status.textContent='Odjava ni uspela.';}finally{busy=false;draw();}});
}
