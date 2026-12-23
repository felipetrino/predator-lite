; Ao desinstalar, remove os dados do app e a tarefa "Iniciar com o Windows".
; Numa atualizacao, os dois ficam.
!macro customUnInstall
  ${ifNot} ${isUpdated}
    RMDir /r "$PROGRAMFILES64\PredatorLite Data"
    nsExec::Exec '"$SYSDIR\schtasks.exe" /Delete /TN "PredatorLite" /F'
    Pop $R0
  ${endIf}
!macroend
