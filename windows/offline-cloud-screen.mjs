import {bindCloudLogin} from './offline-cloud-login-view.mjs';
import {createOfflineSession} from './offline-session.mjs';
const get=id=>document.getElementById(id);
const controller=bindCloudLogin({createClient:window.supabase.createClient,form:get('login'),email:get('email'),password:get('password'),status:get('status'),root:get('overview'),refresh:get('refresh'),openSession:async userId=>{const input=get('vault');try{return await createOfflineSession('cloud-read:'+userId,input.value);}finally{input.value='';}}});
get('logout').addEventListener('click',()=>controller.logout().catch(()=>{get('status').textContent='Odjava ni uspela.';}));
