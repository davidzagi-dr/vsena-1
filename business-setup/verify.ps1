$ErrorActionPreference = 'Stop'
$root = Join-Path $env:LOCALAPPDATA 'Programs\kamenZAGI-Poslovanje'
$links = @('DesktopDirectory','Programs') | ForEach-Object {Join-Path ([Environment]::GetFolderPath($_)) 'kamenZAGI Poslovanje.lnk'}
$ws = New-Object -ComObject WScript.Shell
foreach ($pass in 1,2) {
  $setup = Start-Process -FilePath '.\kamenZAGI-Poslovanje-1.0.0.exe' -ArgumentList '/S' -Wait -PassThru
  if ($setup.ExitCode -ne 0) {throw "Setup failed $($setup.ExitCode)"}
  foreach ($link in $links) {
    if (!(Test-Path -LiteralPath $link)) {throw "Missing link $link"}
    $s = $ws.CreateShortcut($link)
    if ((Split-Path $s.TargetPath -Leaf) -ne 'msedge.exe' -or !(Test-Path $s.TargetPath)) {throw 'Expected Edge'}
    if ($s.Arguments -cne '--app=https://davidzagi-dr.github.io/vsena-1/') {throw 'Unexpected target'}
    if (!(Test-Path ($s.IconLocation.Split(',')[0]))) {throw 'Missing icon'}
  }
  if ($pass -eq 1) {Set-Content (Join-Path $root 'check.txt') 'fixture'}
  Write-Output "Installation $pass OK"
}
$remove = Start-Process -FilePath (Join-Path $root 'Uninstall.exe') -ArgumentList '/S' -Wait -PassThru
if ($remove.ExitCode -ne 0) {throw 'Uninstall failed'}
foreach ($link in $links) {if (Test-Path -LiteralPath $link) {throw "Remaining shortcut $link"}}
if (!(Test-Path (Join-Path $root 'check.txt'))) {throw 'Unexpected file deletion'}
Write-Output 'Uninstallation OK'
