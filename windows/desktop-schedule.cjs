const {execFile}=require('node:child_process');
const {promisify}=require('node:util');
const path=require('node:path');
const launch=promisify(execFile);
function exec(exe,args,options){
 // PowerShell must never wait for redirected input during shutdown.
 const pending=launch(exe,args,options);
 pending.child.stdin?.end();
 return pending;
}
const kinds=['project','deadline','task','important','invoice'];
const script=Buffer.from(String.raw`
$ErrorActionPreference='Stop'
Import-Module "$PSHOME\Modules\Microsoft.PowerShell.Utility\Microsoft.PowerShell.Utility.psd1" -ErrorAction Stop
$PSModuleAutoLoadingPreference='None'
[Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType=WindowsRuntime] | Out-Null
[Windows.UI.Notifications.ScheduledToastNotification, Windows.UI.Notifications, ContentType=WindowsRuntime] | Out-Null
[Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom.XmlDocument, ContentType=WindowsRuntime] | Out-Null
$n=[Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier('si.zagorc.kamenzagi.dev')
function Clear-KamenSchedule {
 foreach($old in @($n.GetScheduledToastNotifications())){
  if($old.Id -match '^KZD[0-9]{1,2}$'){$n.RemoveFromSchedule($old)}
 }
}
Clear-KamenSchedule
$labels=@('Prihajajoči projekt','Rok izdelave','Koledarsko opravilo','Pomembno opravilo','Zapadel račun')
$i=0
try {
 foreach($item in (ConvertFrom-Json -InputObject $env:KZ_REMINDERS)){
  if([string]$n.Setting -ne 'Enabled'){throw 'Notifications disabled'}
  $at=[DateTimeOffset]::FromUnixTimeMilliseconds([long]$item.at)
  $xml=[Windows.Data.Xml.Dom.XmlDocument]::new()
  $xml.LoadXml('<toast><visual><binding template="ToastGeneric"><text>kamenZAGI</text><text>' + $labels[[int]$item.kind] + ' – preveri v aplikaciji.</text></binding></visual></toast>')
  $toast=[Windows.UI.Notifications.ScheduledToastNotification]::new($xml,$at)
  $toast.Id="KZD$i"
  $n.AddToSchedule($toast)
  $i++
 }
 $actual=@($n.GetScheduledToastNotifications() | Where-Object { $_.Id -match '^KZD[0-9]{1,2}$' })
 if($actual.Count -ne $i){throw 'Incomplete schedule'}
 Write-Output "OK:$i"
} catch {Clear-KamenSchedule;throw}
`,'utf16le').toString('base64');

async function replaceSchedule(rows,{run=exec,platform=process.platform,root=process.env.SystemRoot,now=Date.now()}={}){
 if(platform!=='win32'||!root||!path.win32.isAbsolute(root)||!Array.isArray(rows)||rows.length>64)throw Error('Neveljaven urnik.');
 const payload=rows.map(row=>{
  const kind=kinds.indexOf(row?.kind),at=row?.at;
  if(kind<0||!Number.isSafeInteger(at)||at<=now||at>now+31*86400000)throw Error('Neveljaven opomnik.');
  return {kind,at};
 });
 const exe=path.win32.join(root,'System32','WindowsPowerShell','v1.0','powershell.exe');
 const result=await run(exe,['-NoLogo','-Mta','-NoProfile','-NonInteractive','-InputFormat','Text','-OutputFormat','Text','-EncodedCommand',script],{
  shell:false,windowsHide:true,timeout:20000,maxBuffer:16384,
  env:{...Object.fromEntries(['TEMP','TMP','USERPROFILE','LOCALAPPDATA','APPDATA','ProgramData','ProgramFiles'].filter(k=>process.env[k]).map(k=>[k,process.env[k]])),
   PATH:path.win32.join(root,'System32'),SystemRoot:root,windir:root,PSModulePath:path.win32.join(path.win32.dirname(exe),'Modules'),KZ_REMINDERS:JSON.stringify(payload)}
 });
 if(result.stdout.trim()!=='OK:'+rows.length)throw Error('Windows ni potrdil urnika.');
 return true;
}
// The marker contains no business data. A locked launch must not consume
// reminders. The unlocked controller takes ownership via the cutoff IPC.
function scheduleLifecycle(marker,{replace=replaceSchedule,now=Date.now}={}){
 const fs=require('node:fs/promises');
 let flight=null;
 async function cancel(){
  try{await fs.access(marker);}catch(e){if(e.code==='ENOENT')return now();throw e;}
  const cutoff=now();
  await replace([]);
  await fs.rm(marker,{force:true});
  return cutoff;
 }
 return {
  takeover(){
   if(!flight)flight=cancel().finally(()=>{flight=null;});
   return flight;
  },
  async submit(rows){
   if(flight)await flight;
   if(!rows.length)return;
   await fs.writeFile(marker,'1',{mode:0o600});
   await replace(rows);
  }
 };
}
module.exports={replaceSchedule,scheduleLifecycle};
