; When updating, electron-builder keeps the old shortcut, and Windows may show a blank icon.
; Recreate only the shortcuts that still exist.
!macro recreateLink LINK
  ${if} ${FileExists} "${LINK}"
    Delete "${LINK}"
    CreateShortCut "${LINK}" "$appExe" "" "$appExe" 0 "" "" "${APP_DESCRIPTION}"
    ClearErrors
    WinShell::SetLnkAUMI "${LINK}" "${APP_ID}"
  ${endIf}
!macroend

!macro customInstall
  !insertmacro recreateLink "$newStartMenuLink"
  !insertmacro recreateLink "$newDesktopLink"
  System::Call 'Shell32::SHChangeNotify(i 0x8000000, i 0, i 0, i 0)'
!macroend

; When uninstalling, restore the PredatorSense button and remove the app's data
; and the "Start with Windows" task. An update keeps all of this.
!macro customUnInstall
  ${ifNot} ${isUpdated}
    ExecWait '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" --remove-button'
    RMDir /r "$PROGRAMFILES64\PredatorLite Data"
    nsExec::Exec '"$SYSDIR\schtasks.exe" /Delete /TN "PredatorLite" /F'
    Pop $R0
  ${endIf}
!macroend
