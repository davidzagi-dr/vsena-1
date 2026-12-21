import {resolveDesktopGoogleBackend} from "./offline-google-backend-config.mjs";

// Use only the public Supabase key; keep authentication tokens in memory.
export function createDesktopAuth(createClient, config, trustedPolicy, mobileStaging){
 const backend=resolveDesktopGoogleBackend(config,trustedPolicy);
 if(mobileStaging&&(trustedPolicy?.integrationBuild!==true||!backend.origin.startsWith('https://')||
   typeof mobileStaging.validateRedirect!=='function'||typeof mobileStaging.allowEmail!=='function'))
  throw Error('Mobilna prijava je dovoljena samo v ločenem okolju.');
 const client=createClient(backend.origin,backend.publishableKey,{auth:{persistSession:false,autoRefreshToken:true,detectSessionInUrl:false,flowType:'pkce'}});
 let active=false;
 function verifyMobileUser(user){
  if(mobileStaging&&!mobileStaging.allowEmail(user?.email))throw Error('Ta račun ni na seznamu testnih računov.');
 }
 const unavailable=()=>Error('Prijave trenutno ni mogoče preveriti. Preveri internetno povezavo in poskusi znova.');
 const temporary=e=>e?.name==='AuthRetryableFetchError'||e?.name==='TimeoutError'||
  e?.name==='TypeError'||[0,408,429,500,502,503,504].includes(e?.status);
 // Only repeat identity and approval reads, never the rotating session exchange.
 async function verifyRead(read){
  for(let attempt=0;attempt<2;attempt++){
   let response;
   try{response=await read();}
   catch(error){if(!temporary(error))throw error;response={error};}
   if(!response?.error||!temporary(response.error)&&!temporary(response))return response;
   if(attempt||response.status===429||response.error.status===429)throw unavailable();
   await new Promise(resolve=>setTimeout(resolve,300));
  }
 }
 async function approved(userId){
  if(!userId)throw Error('Prijava ni uspela.');
  const approval=await verifyRead(()=>client.from('app_users').select('user_id').eq('user_id',userId).maybeSingle());
  if(!approval.error&&approval.data===null&&(approval.status===undefined||approval.status===200))
   throw Object.assign(Error('Uporabnik ni odobren.'),{deniedUserId:userId});
  if(approval.error||approval.data?.user_id!==userId)throw Error('Uporabnik ni odobren.');
  return {client,userId};
 }
 return {
 async login(email,password){
  if(active)throw Error('Prijava že poteka.');
  active=true;
  try{
   const {data,error}=await client.auth.signInWithPassword({email:email.trim(),password});
   const userId=data?.user?.id;
   if(error||!userId)throw Error('Prijava ni uspela.');
   verifyMobileUser(data.user);
   return await approved(userId);
  }catch(error){try{await client.auth.signOut({scope:'local'});}catch{}throw error;}
  finally{active=false;}
 },
 async beginGoogleLogin(redirectTo){
  const target=new URL(redirectTo);
  if(mobileStaging){
   if(!mobileStaging.validateRedirect(redirectTo))throw Error('Neveljaven mobilni povratni naslov.');
  }else if(target.protocol!=='http:'||target.hostname!=='127.0.0.1'||!target.port||target.pathname!=='/oauth/callback'||target.search||target.hash||target.username||target.password)throw Error('Neveljaven lokalni povratni naslov.');
  const {data,error}=await client.auth.signInWithOAuth({provider:'google',options:{redirectTo,skipBrowserRedirect:true,queryParams:{prompt:'select_account'}}});
  if(error||!data?.url)throw Error('Google prijave ni mogoče začeti.');
  return data.url;
 },
 async finishGoogleLogin(code){
  if(active)throw Error('Prijava že poteka.');
  active=true;
  try{
   if(typeof code!=='string'||!code.trim())throw Error('Manjka prijavna koda.');
   const {error}=await client.auth.exchangeCodeForSession(code);
   if(error)throw Error('Google prijava ni uspela.');
   const result=await verifyRead(()=>client.auth.getUser());
   if(result.error)throw Error('Google prijava ni uspela.');
   verifyMobileUser(result.data?.user);
   return {...await approved(result.data?.user?.id),verifiedEmail:result.data.user.email};
  }catch(error){try{await client.auth.signOut({scope:'local'});}catch{}throw error;}
  finally{active=false;}
 },
 async acceptGoogleSession(accessToken,refreshToken){
  if(active)throw Error('Prijava že poteka.');
  active=true;
  try{
   if(!accessToken||!refreshToken)throw Error('Manjka seja Google prijave.');
   const {error}=await client.auth.setSession({access_token:accessToken,refresh_token:refreshToken});
   if(error)throw Error('Google prijava ni uspela.');
   const result=await verifyRead(()=>client.auth.getUser());
   if(result.error)throw Error('Google prijava ni uspela.');
   verifyMobileUser(result.data?.user);
   return await approved(result.data?.user?.id);
  }catch(error){try{await client.auth.signOut({scope:'local'});}catch{}throw error;}
  finally{active=false;}
 },
 async resume(refreshToken, expectedUserId){
  if(active)throw Error('Prijava že poteka.');
  active=true;
  try{
   if(!refreshToken||!expectedUserId)throw Error('Na tej napravi ni shranjene prijave.');
   let response;
   try{response=await client.auth.refreshSession({refresh_token:refreshToken});}
   catch(error){if(temporary(error))throw unavailable();throw Error('Prijave ni mogoče obnoviti.');}
   const {error}=response;
   if(temporary(error))throw unavailable();
   if(error)throw Error('Shranjena prijava je potekla. Ponovno se prijavi.');
   const result=await verifyRead(()=>client.auth.getUser());
   if(result.error||result.data?.user?.id!==expectedUserId)throw Error('Račun se je spremenil.');
   verifyMobileUser(result.data?.user);
   return {...await approved(expectedUserId),verifiedEmail:result.data.user.email};
  }catch(error){try{await client.auth.signOut({scope:'local'});}catch{}throw error;}
  finally{active=false;}
 },
 async logout(){const result=await client.auth.signOut({scope:'local'});if(result?.error)throw Error('Spletna odjava ni bila potrjena.');}
 };
}
