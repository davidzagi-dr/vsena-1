const denied=()=>Error('Upravljanje uporabnikov je na voljo samo odobrenemu skrbniku.');
export function desktopUserAdmin({client,userId,isolated,online=()=>navigator.onLine}){
 let entries=new Map();
 function assertMode(){if(!isolated)throw denied();if(!online())throw Error('Za upravljanje uporabnikov potrebuješ internetno povezavo.');}
 async function same(){
  assertMode();
  const {data,error}=await client.auth.getSession();
  if(error||!data?.session?.access_token||data.session.user?.id!==userId)throw denied();
 }
 async function verified(){
  await same();
  const member=await client.from('app_users').select('user_id').eq('user_id',userId).maybeSingle();
  if(member.error||member.data?.user_id!==userId)throw denied();
  await same();
 }
 return {
  async list(){
   entries=new Map();
   await verified();
   const {data,error}=await client.rpc('zagorc_users');
   await same();
   if(error||!Array.isArray(data))throw denied();
   if(data.some(row=>typeof row?.user_id!=='string'||!row.user_id||
                     typeof row.email!=='string'||!row.email||typeof row.approved!=='boolean')||
      new Set(data.map(row=>row.user_id)).size!==data.length||
      !data.some(row=>row.user_id===userId&&row.approved))throw denied();
   entries=new Map(data.map(({user_id,email,approved})=>[user_id,{user_id,email,approved}]));
   return [...entries.values()].map(row=>({...row}));
  },
  async change(target,allow_access){
   if(target===userId||typeof allow_access!=='boolean'||entries.get(target)?.approved!==!allow_access)throw denied();
   entries=new Map();
   await verified();
   // Only the server can authorize mutations. Never pass a caller role or ID.
   const {error}=await client.rpc('zagorc_approve',{target,allow_access});
   await same();
   if(error)throw denied();
  },
 };
}
