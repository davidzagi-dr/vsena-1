Unicode True
!include "MUI2.nsh"
!include "LogicLib.nsh"
Name "kamenZAGI Poslovanje"
OutFile "kamenZAGI-Poslovanje-1.0.0.exe"
RequestExecutionLevel user
InstallDir "$LOCALAPPDATA\Programs\kamenZAGI-Poslovanje"
!define SITE "https://davidzagi-dr.github.io/vsena-1/"
!define LINK "kamenZAGI Poslovanje.lnk"
!define ARP "Software\Microsoft\Windows\CurrentVersion\Uninstall\kamenZAGI-Poslovanje"
!define MUI_ICON "..\windows\build\kamenzagi.ico"
!define MUI_UNICON "..\windows\build\kamenzagi.ico"
!define MUI_WELCOMEPAGE_TITLE "kamenZAGI Poslovanje"
!define MUI_WELCOMEPAGE_TEXT "Namestitev za trenutnega uporabnika ustvari bližnjici na namizju in v meniju Start. Poslovna aplikacija se odpre v oknu Microsoft Edge. Za prvo prijavo potrebujete internet. Uporabite isti račun kot na telefonu.$\r$\n$\r$\nRazvojna različica ostane ločena."
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "Slovenian"
Section
 SetShellVarContext current
 StrCpy $0 "$PROGRAMFILES32\Microsoft\Edge\Application\msedge.exe"
 ${IfNot} ${FileExists} "$0"
  StrCpy $0 "$PROGRAMFILES64\Microsoft\Edge\Application\msedge.exe"
 ${EndIf}
 ${IfNot} ${FileExists} "$0"
  MessageBox MB_OK|MB_ICONSTOP "Za to bližnjico potrebujete Microsoft Edge. Poslovno aplikacijo lahko odprete tudi na ${SITE}" /SD IDOK
  SetErrorLevel 1
  Abort
 ${EndIf}
 SetOutPath "$INSTDIR"
 File /oname=kamenZAGI.ico "..\windows\build\kamenzagi.ico"
 ClearErrors
 WriteUninstaller "$INSTDIR\Uninstall.exe"
 CreateShortcut "$DESKTOP\${LINK}" "$0" "--app=${SITE}" "$INSTDIR\kamenZAGI.ico" 0
 CreateShortcut "$SMPROGRAMS\${LINK}" "$0" "--app=${SITE}" "$INSTDIR\kamenZAGI.ico" 0
 WriteRegStr HKCU "${ARP}" "DisplayName" "kamenZAGI Poslovanje"
 WriteRegStr HKCU "${ARP}" "DisplayVersion" "1.0.0"
 WriteRegStr HKCU "${ARP}" "DisplayIcon" "$INSTDIR\kamenZAGI.ico"
 WriteRegStr HKCU "${ARP}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
 IfErrors 0 done
 SetErrorLevel 2
 Abort
 done:
SectionEnd
Section "Uninstall"
 SetShellVarContext current
 Delete "$DESKTOP\${LINK}"
 Delete "$SMPROGRAMS\${LINK}"
 Delete "$INSTDIR\kamenZAGI.ico"
 Delete "$INSTDIR\Uninstall.exe"
 DeleteRegKey HKCU "${ARP}"
 RMDir "$INSTDIR"
SectionEnd
