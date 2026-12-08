const {execFile}=require('node:child_process');
const {promisify}=require('node:util');
const path=require('node:path');
const exec=promisify(execFile);

// The script is fixed; a filename is data passed through a separate variable.
const script=Buffer.from(String.raw`
$ErrorActionPreference = 'Stop'
Import-Module -Name (Join-Path $PSHOME 'Modules\Microsoft.PowerShell.Security\Microsoft.PowerShell.Security.psd1')
$s = Microsoft.PowerShell.Security\Get-AuthenticodeSignature -LiteralPath $env:KAMENZAGI_AUTHENTICODE_FILE
$hash = $null
if ($s.SignerCertificate) {
  $sha256 = [System.Security.Cryptography.SHA256]::Create()
  try { $hash = [BitConverter]::ToString($sha256.ComputeHash($s.SignerCertificate.RawData)).Replace('-', '').ToLowerInvariant() }
  finally { $sha256.Dispose() }
}
@{ status = [string]$s.Status; certificateSha256 = $hash } | ConvertTo-Json -Compress
`,'utf16le').toString('base64');
const pinOK=pin=>typeof pin==='string'&&/^[a-f0-9]{64}$/.test(pin);
async function inspectAuthenticode(file,{platform=process.platform,systemRoot=process.env.SystemRoot,run=exec}={}){
 if(platform!=='win32'||typeof systemRoot!=='string'||!path.win32.isAbsolute(systemRoot)||!path.win32.isAbsolute(file)||!file.toLowerCase().endsWith('.exe'))throw Error('Preverjanje podpisa EXE je na voljo samo v Windows.');
 const powershell=path.win32.join(systemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe');
 const modules=path.win32.join(path.win32.dirname(powershell),'Modules');
 const result=await run(powershell,['-NoLogo','-NoProfile','-NonInteractive','-EncodedCommand',script],{
  shell:false,windowsHide:true,timeout:30000,maxBuffer:16384,
  env:{...process.env,PSModulePath:modules,KAMENZAGI_AUTHENTICODE_FILE:file},
 });
 const info=JSON.parse(result.stdout);
 if(!info||typeof info.status!=='string'||!(info.certificateSha256===null||pinOK(info.certificateSha256)))throw Error('Windows ni vrnil veljavnega rezultata podpisa.');
 return info;
}
async function assertAuthenticode(file,certificatePins,inspect=inspectAuthenticode){
 if(!Array.isArray(certificatePins)||!certificatePins.length||!certificatePins.every(pinOK))throw Error('Windows založnik še ni nastavljen.');
 const info=await inspect(file);
 if(info?.status!=='Valid'||!certificatePins.includes(info.certificateSha256))throw Error('Windows podpis založnika ni zaupanja vreden.');
}
module.exports={inspectAuthenticode,assertAuthenticode};
