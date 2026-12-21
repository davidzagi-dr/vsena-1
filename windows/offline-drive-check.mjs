const localHour=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Ljubljana',hour:'2-digit',hourCycle:'h23'});
const localDate=new Intl.DateTimeFormat('sl-SI',{dateStyle:'medium',timeStyle:'short',timeZone:'Europe/Ljubljana'});
const hour=3600000;
const fields=['clients','projects','offers','invoices','trash'];

// Match the two possible UTC cron slots, including the first 02:00 in autumn
// and 03:00 on the spring day with no 02:00.
export function lastNightlySlot(now){
 const midnight=Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),now.getUTCDate());
 for(const day of [midnight,midnight-24*hour]){
  const slot=+localHour.format(day)===2?day:day+hour;
  if(slot<=now.getTime())return slot;
 }
 throw Error('Neveljaven čas preverjanja.');
}

export function driveStatus(data,now=new Date()){
 if(typeof data?.connected!=='boolean')throw Error('Stanja kopije ni mogoče potrditi.');
 const last=typeof data.lastSuccessAt==='string'?Date.parse(data.lastSuccessAt):NaN;
 const valid=Number.isFinite(last)&&last<=now.getTime()+300000;
 const when=valid?localDate.format(last):data.lastSuccessAt?'neveljaven čas':'še ni ustvarjena';
 let note='';
 if(data.needsReconnect)note='Ponovno poveži Google Drive.';
 else if(!data.connected)note='Drive ni povezan.';
 else if(data.running)note='Kopiranje poteka.';
 else if(data.backupFailed)note='Zadnje kopiranje ni uspelo.';
 else if(data.backupError)note='Povezave z Drivom ni mogoče potrditi.';
 else if(!valid)note='Uspešna kopija ni potrjena.';
 else if(last<lastNightlySlot(now))note='Po zadnjem predvidenem terminu še ni potrjene kopije.';
 return 'Zadnja uspešna kopija: '+when+'. '+note;
}

export async function checkRestore(request,progress,active){
 let start=0,stamp,total,counts;
 while(active()){
  progress(start,total);
  const report=await request('drive-backup',{action:'restore-trial',start,stamp});
  if(!active())return null;
  if(report?.ok!==true||typeof report.stamp!=='string'||!Number.isFinite(Date.parse(report.stamp))||
     !Number.isSafeInteger(report.total)||report.total<1||
     report.checked!==Math.min(start+5,report.total)||
     !fields.every(k=>Number.isSafeInteger(report.counts?.[k])&&report.counts[k]>=0))
   throw Error('Nepopolno poročilo o obnovitvi.');
  if(start&&(stamp!==report.stamp||total!==report.total||fields.some(k=>counts[k]!==report.counts[k])))
   throw Error('Kopija se je spremenila. Ponovi preizkus.');
  stamp=report.stamp;total=report.total;counts={...report.counts};start=report.checked;
  if(start===total)return {stamp,total,counts};
 }
 return null;
}
