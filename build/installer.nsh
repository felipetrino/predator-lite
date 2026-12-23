; Ao atualizar, o electron-builder mantem o atalho antigo, e o Windows pode mostrar um icone em branco.
; Recria so os atalhos que ainda existem.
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

; Ao desinstalar, devolve o botao do PredatorSense ao normal e remove os dados do app
; e a tarefa "Iniciar com o Windows". Numa atualizacao, tudo isso fica.
!macro customUnInstall
  ${ifNot} ${isUpdated}
    ExecWait '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" --remove-button'
    RMDir /r "$PROGRAMFILES64\PredatorLite Data"
    nsExec::Exec '"$SYSDIR\schtasks.exe" /Delete /TN "PredatorLite" /F'
    Pop $R0
  ${endIf}
!macroend
