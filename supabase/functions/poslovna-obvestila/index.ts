import webpush from "npm:web-push@3.6.7";
import {createClient} from "npm:@supabase/supabase-js@2.49.4";
import {defaults,labels,validRules,localClock,due} from "./rules.js";
const db=createClient(Deno.env.get("SUPABASE_URL")!,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,{auth:{persistSession:false}});
const cors={"Access-Control-Allow-Origin":"https://davidzagi-dr.github.io","Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info","Access-Control-Allow-Methods":"POST, OPTIONS","Content-Type":"application/json","Cache-Control":"no-store"};
const json=(value:unknown,status=200)=>new Response(JSON.stringify(value),{status,headers:cors});
function read(r:any){if(r.error) throw Error("database");return r.data;}
async function keys(){
  return read(await db.rpc("zagorc_push_vapid")) ||
    read(await db.rpc("zagorc_push_vapid",{p_initial:webpush.generateVAPIDKeys()}));
}
function endpointOK(raw:string){
  try{
    const u=new URL(raw);
    return u.protocol==="https:" && !u.port && !u.username && !u.password && !u.hash &&
      (u.hostname==="fcm.googleapis.com" || u.hostname==="updates.push.services.mozilla.com" ||
       u.hostname.endsWith(".push.services.mozilla.com") || u.hostname==="web.push.apple.com" ||
       u.hostname.endsWith(".push.apple.com") || u.hostname.endsWith(".notify.windows.com"));
  }catch{return false;}
}
async function deliver(device:any, payload:Record<string,string>, vapid:any){
  if(!endpointOK(device.endpoint))throw Error("endpoint");
  const request=webpush.generateRequestDetails({endpoint:device.endpoint,keys:device.keys},JSON.stringify(payload),
    {TTL:43200,vapidDetails:{subject:"mailto:kamnosestvo.zagorc1@gmail.com",...vapid}});
  const response=await fetch(device.endpoint,{method:"POST",headers:request.headers,body:request.body,
    redirect:"error",signal:AbortSignal.timeout(6000)});
  if(response.status===404||response.status===410){
    read(await db.from("zagorc_push_devices").update({active:false}).eq("id",device.id));
    return false;
  }
  if(!response.ok)throw Error("push");
  return true;
}
async function tick(){
  const devices=read(await db.from("zagorc_push_devices").select("*").eq("active",true));
  if(!devices.length)return {accepted:0,failed:0};
  const prefs=read(await db.from("zagorc_push_preferences").select("user_id,rules"));
  const events=read(await db.rpc("zagorc_push_events"));
  const vapid=await keys(),clock=localClock(new Date());
  let accepted=0,failed=0;
  for(const device of devices){
    const rules={...defaults,...prefs.find((x:any)=>x.user_id===device.user_id)?.rules};
    for(const ev of events){
      const eventKey=due(ev,rules,clock);
      if(!eventKey || !read(await db.rpc("zagorc_push_claim",{p_device:device.id,p_key:eventKey})))continue;
      try{
        if(!await deliver(device,{title:labels[ev.kind],kind:ev.kind,id:ev.id,owner:device.user_id,tag:eventKey},vapid))break;
        read(await db.from("zagorc_push_receipts").update({delivered:true}).match({device_id:device.id,event_key:eventKey}));
        accepted++;
      }catch{failed++;}
    }
  }
  return {accepted,failed};
}
Deno.serve(async req=>{
  if(req.method==="OPTIONS")return new Response(null,{headers:cors});
  if(req.method!=="POST")return json({},405);
  try{
    const body=await req.json();
    if(body.action==="tick"){
      const secret=req.headers.get("X-Zagorc-Push");
      if(!secret || !read(await db.rpc("zagorc_push_tick_allowed",{p_secret:secret})))return json({},403);
      const result=await tick();return json(result,result.failed?503:200);
    }
    const jwt=req.headers.get("Authorization")?.match(/^Bearer (.+)$/i)?.[1];
    if(!jwt)return json({error:"Prijava je obvezna."},401);
    const {data:{user},error}=await db.auth.getUser(jwt);
    if(error || !user || !read(await db.from("app_users").select("user_id").eq("user_id",user.id).maybeSingle()))return json({},403);
    if(body.action==="settings"){
      const rules=read(await db.from("zagorc_push_preferences").select("rules").eq("user_id",user.id).maybeSingle())?.rules;
      const endpoint=body.endpoint;
      const device=typeof endpoint==="string"&&endpoint.length<=4096&&endpointOK(endpoint)
        ?read(await db.from("zagorc_push_devices").select("active,user_id").eq("endpoint",endpoint).maybeSingle()):null;
      // Do not change another account's active subscription on a shared device.
      // Return no information about that account, only that the endpoint is in use.
      return json({rules:{...defaults,...rules},publicKey:(await keys()).publicKey,
        active:!!device?.active&&device.user_id===user.id,occupied:!!device?.active&&device.user_id!==user.id});
    }
    if(body.action==="preferences" && validRules(body.rules)){
      const rules=Object.fromEntries(Object.keys(defaults).map(k=>[k,{enabled:body.rules[k].enabled,days:body.rules[k].days,time:body.rules[k].time}]));
      read(await db.from("zagorc_push_preferences").upsert({user_id:user.id,rules}));return json({ok:true});
    }
    if(body.action==="test"){
      if(typeof body.endpoint!=="string"||!endpointOK(body.endpoint))return json({error:"Najprej vključi obvestila na tej napravi."},400);
      const device=read(await db.from("zagorc_push_devices").select("*").match({user_id:user.id,endpoint:body.endpoint,active:true}).maybeSingle());
      if(!device)return json({error:"Najprej vključi obvestila na tej napravi."},409);
      const key="test/"+Math.floor(Date.now()/60000);
      if(!read(await db.rpc("zagorc_push_claim",{p_device:device.id,p_key:key})))return json({error:"Preizkus lahko ponoviš čez minuto."},429);
      const ok=await deliver(device,{title:"Preizkus obvestil kamenZAGI",kind:"test",id:"",owner:user.id,tag:key},await keys());
      if(!ok)return json({error:"Naročnina je potekla. Ponovno vključi obvestila na tej napravi."},409);
      read(await db.from("zagorc_push_receipts").update({delivered:true}).match({device_id:device.id,event_key:key}));
      return json({ok:true});
    }
    if(body.action==="disable"){
      read(await db.from("zagorc_push_devices").update({active:false}).match({user_id:user.id,endpoint:body.endpoint}));return json({ok:true});
    }
    if(body.action==="subscribe"){
      const sub=body.subscription;
      if(typeof sub?.endpoint!=="string"||sub.endpoint.length>4096||!endpointOK(sub.endpoint)||
         !/^[\w-]{87}$/.test(sub.keys?.p256dh||"") || !/^[\w-]{22}$/.test(sub.keys?.auth||""))return json({error:"Neveljavna naročnina naprave."},400);
      const existing=read(await db.from("zagorc_push_devices").select("id,user_id").eq("endpoint",sub.endpoint).maybeSingle());
      if(existing && existing.user_id!==user.id)return json({error:"Na tej napravi izključi prejšnjo naročnino in znova vključi obvestila."},409);
      const fields={keys:{auth:sub.keys.auth,p256dh:sub.keys.p256dh},active:true};
      if(existing)read(await db.from("zagorc_push_devices").update(fields).eq("id",existing.id).eq("user_id",user.id));
      else read(await db.from("zagorc_push_devices").insert({...fields,endpoint:sub.endpoint,user_id:user.id}));
      return json({ok:true});
    }
    return json({error:"Neveljavna nastavitev."},400);
  }catch{return json({error:"Obvestil trenutno ni mogoče obdelati."},500);}
});