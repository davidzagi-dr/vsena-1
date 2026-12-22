!define KZ_BUSINESS_LINK "$SMPROGRAMS\kamenZAGI - Poslovna aplikacija.lnk"

!macro customInstall
  ${If} ${FileExists} "$INSTDIR\resources\business-preview\business-entry"
    CreateShortCut "${KZ_BUSINESS_LINK}" "$INSTDIR\${APP_EXECUTABLE_FILENAME}" "--business-live" "$INSTDIR\${APP_EXECUTABLE_FILENAME}" 0 SW_SHOWNORMAL "" "Odpri poslovno prijavo kamenZAGI"
  ${EndIf}
!macroend

!macro customUnInstall
  Delete "${KZ_BUSINESS_LINK}"
!macroend
