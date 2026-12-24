; (ABR1223) Al desinstalar StarSeed OS, quita su entrada del menú del botón derecho y de «Abrir con».
; La escribe la propia app en la cuenta de la persona (src/archivos_abiertos.rs). StarSeed Nexus y StarSeed Café usan
; esta misma configuración: por eso se mira el identificador, para que desinstalarlos no toque la entrada de StarSeed OS.
; Al actualizar también puede pasar por aquí: la app la vuelve a poner en cuanto se abre.
!macro NSIS_HOOK_POSTUNINSTALL
  !if "${BUNDLEID}" == "app.starseed.os"
    DeleteRegKey HKCU "Software\Classes\*\shell\StarSeedOS"
    DeleteRegKey HKCU "Software\Classes\Applications\${MAINBINARYNAME}.exe"
  !endif
!macroend

; (VPN1224B) Quita la VPN de todo el aparato: su servicio y su carpeta, que lleva una clave. Solo al desinstalar de verdad: al
; actualizar se queda puesta. Va antes de borrar los archivos porque lo hace el propio programa de la VPN.
!macro NSIS_HOOK_PREUNINSTALL
  !if "${BUNDLEID}" == "app.starseed.os"
    ${If} $UpdateMode <> 1
    ${AndIf} ${FileExists} "$INSTDIR\starseed-vpn.exe"
      nsExec::Exec '"$INSTDIR\starseed-vpn.exe" raiz-quitar'
      Pop $0
    ${EndIf}
  !endif
!macroend
