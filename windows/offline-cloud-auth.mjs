// Use only the public Supabase key; keep authentication tokens in memory.
export function createDesktopAuth(createClient){
 const client=createClient('https://hxvwahlwcyztwzomfupy.supabase.co','sb_publishable_1ce2zfNQrTHfb4ag7dTLlw_nTcCLxJr',{auth:{persistSession:false,autoRefreshToken:true,detectSessionInUrl:false}});
 let active=false;
 return {
 async login(email,password){
  if(active)throw Error('Prijava že poteka.');
  active=true;
  try{
   const {data,error}=await client.auth.signInWithPassword({email:email.trim(),password});
   const userId=data?.user?.id;
   if(error||!userId)throw Error('Prijava ni uspela.');
   const approval=await client.from('app_users').select('user_id').eq('user_id',userId).maybeSingle();
   if(approval.error||approval.data?.user_id!==userId)throw Error('Uporabnik ni odobren.');
   return {client,userId};
  }catch(error){try{await client.auth.signOut({scope:'local'});}catch{}throw error;}
  finally{active=false;}
 },
 async logout(){await client.auth.signOut({scope:'local'});}
 };
}
