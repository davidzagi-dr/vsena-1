// Injected connectivity and timer interfaces; no cloud access by default.
export function createSyncController({engine,online,events,onStatus=()=>{},interval=30000,timers=globalThis}){
 let running=false,paused=false,active=null,timer=null;
 const status=s=>onStatus(s);
 function tick(){
  if(!running||paused)return Promise.resolve();
  if(active)return active;
  if(!online()){status('offline');return Promise.resolve();}
  status('syncing');
  active=Promise.resolve().then(()=>engine.sync()).then(s=>{if(running)status(s);}).catch(e=>{
   if(String(e.message).includes('SYNC_CONFLICT')){paused=true;if(running)status('conflict');}
   else if(running&&String(e.message).includes('AUTH_REQUIRED'))status('auth-required');
   else if(running)status(online()?'retry':'offline');
  }).finally(()=>{active=null;});
  return active;
 }
 const reconnect=()=>void tick();
 return {
  start(){if(running)return;running=true;events.addEventListener('online',reconnect);events.addEventListener('offline',reconnect);timer=timers.setInterval(reconnect,interval);return tick();},
  stop(){running=false;events.removeEventListener('online',reconnect);events.removeEventListener('offline',reconnect);if(timer!==null)timers.clearInterval(timer);timer=null;return active??Promise.resolve();},
  tick,
  resume(){paused=false;return tick();}
 };
}
