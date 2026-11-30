; (TRM1129W) Hooks NSIS para instalar/desinstalar el servicio StarSeedAyudante en Windows.
; Se incluye desde tauri.conf.json → bundle.windows.nsis.installerHooks (Tauri 2).
; installMode perMachine ya está configurado en tauri.conf.json (requiere UAC).

!include LogicLib.nsh
!include x64.nsh
!include StrFunc.nsh

; StrFunc: extraer el SID de `whoami /user` para la ACL del named pipe.
; Se declara con ${Using:StrFunc} para que NSIS genere también las variantes `Un*`.
${Using:StrFunc} StrStr
${Using:StrFunc} StrRep
${Using:StrFunc} UnStrStr

; Nombre del servicio (debe coincidir con SERVICIO_AYUDANTE del crate ayudante-windows)
!define STARSEED_SERVICE_NAME "StarSeedAyudante"
; Ruta relativa al ejecutable del ayudante dentro del directorio de instalación
!define STARSEED_AYUDANTE_EXE "$INSTDIR\ayudante.exe"
; Ejecutable de la app: el ayudante comprueba que el cliente del pipe sea este binario
!define STARSEED_APP_EXE "$INSTDIR\starseed-native.exe"
; Clave de registro que lee el ayudante (SID del instalador y ruta de la app)
!define STARSEED_REG_KEY "SOFTWARE\StarSeed OS\Ayudante"

; ─── Contrato del binario ayudante.exe (crate native/src-tauri/ayudante-windows) ───
; - Se compila aparte con `cargo build --bin ayudante` y se empaqueta en $INSTDIR.
; - Escucha en \\.\pipe\starseed-ayudante con ACL solo SYSTEM + SID del instalador.
; - El SID y la ruta de la app se guardan aquí en el registro antes de crear el servicio;
;   si faltan, el servicio no puede autenticar al cliente y no arranca.
; - Sin shell libre: solo órdenes tipadas de la lista cerrada.
; Si el binario no está empaquetado, este hook OMITE el servicio en silencio: la app
; sigue instalándose y funciona sin ayudante privilegiado.

; ─── Variables ───
Var STARSEED_SERVICE_EXISTS
Var STARSEED_SERVICE_RUNNING
Var STARSEED_SID_INSTALADOR

; ─── Función: Verificar si el servicio existe ───
Function StarSeed_CheckServiceExists
    Push $R0
    Push $R1
    ClearErrors
    ; sc.exe query devuelve 0 si existe, 1060 si no existe
    nsExec::ExecToLog 'sc.exe query "${STARSEED_SERVICE_NAME}"'
    Pop $R0
    ; $R0 = 0 (existe), 1060 (no existe), otros = error
    StrCmp $R0 "0" 0 +2
    StrCpy $STARSEED_SERVICE_EXISTS "1"
    Goto +1
    StrCpy $STARSEED_SERVICE_EXISTS "0"
    Pop $R1
    Pop $R0
FunctionEnd

; ─── Función: Verificar si el servicio está corriendo ───
Function StarSeed_CheckServiceRunning
    Push $R0
    Push $R1
    Push $R2
    ClearErrors
    ; ExecToStack deja el código en la primera variable y la salida en la segunda.
    nsExec::ExecToStack 'sc.exe query "${STARSEED_SERVICE_NAME}"'
    Pop $R0
    Pop $R1
    ${StrStr} $R2 $R1 "RUNNING"
    ${If} $R0 == "0" ${AndIf} $R2 != ""
        StrCpy $STARSEED_SERVICE_RUNNING "1"
    ${Else}
        StrCpy $STARSEED_SERVICE_RUNNING "0"
    ${EndIf}
    Pop $R2
    Pop $R1
    Pop $R0
FunctionEnd

; ─── Función: Guardar SID del instalador y ruta de la app para el pipe ───
; El servicio corre como SYSTEM y construye la ACL del pipe con este SID.
; Si `whoami` no da un SID, no se escribe el valor y el ayudante no arrancará
; (mejor omitir el servicio que dejarlo con una ACL insegura).
Function StarSeed_GuardarRegistroInstalador
    Push $R0
    Push $R1
    Push $R2
    StrCpy $STARSEED_SID_INSTALADOR ""

    ; whoami /user /fo csv /nh → "DOMINIO\usuario","S-1-5-21-..."
    nsExec::ExecToStack 'whoami /user /fo csv /nh'
    Pop $R0
    Pop $R1
    ${If} $R0 == "0"
        ${StrStr} $R2 $R1 "S-1-5-"
        ${StrRep} $R2 $R2 '"' ''
        ${StrRep} $R2 $R2 '$\r' ''
        ${StrRep} $R2 $R2 '$\n' ''
        ${StrRep} $R2 $R2 ' ' ''
        StrCpy $STARSEED_SID_INSTALADOR $R2
    ${EndIf}

    ${If} $STARSEED_SID_INSTALADOR != ""
        ; El servicio es de 64 bits: escribir en esa vista aunque el instalador sea de 32 bits.
        ; `Default` devuelve la vista del propio instalador para no afectar al resto del NSIS.
        ${If} ${RunningX64}
            SetRegView 64
        ${EndIf}
        WriteRegStr HKLM "${STARSEED_REG_KEY}" "InstaladorSID" "$STARSEED_SID_INSTALADOR"
        WriteRegStr HKLM "${STARSEED_REG_KEY}" "AppPath" "${STARSEED_APP_EXE}"
        SetRegView Default
        DetailPrint "Ayudante: SID del instalador registrado para la ACL del pipe."
    ${Else}
        DetailPrint "Ayudante: no se pudo obtener el SID del instalador; el servicio se omitirá."
    ${EndIf}

    Pop $R2
    Pop $R1
    Pop $R0
FunctionEnd

; ─── Función: Instalar el servicio ───
Function StarSeed_InstallService
    Push $R0
    Push $R1
    Push $R2

    ; Verificar que el ejecutable del ayudante existe. Si no está empaquetado,
    ; se OMITE el servicio sin cuadro de mensaje: la app se instala igual.
    IfFileExists "${STARSEED_AYUDANTE_EXE}" 0 StarSeed_InstallService_SinAyudante

    ; Guardar el SID del instalador y la ruta de la app antes de crear el servicio.
    Call StarSeed_GuardarRegistroInstalador
    ${If} $STARSEED_SID_INSTALADOR == ""
        DetailPrint "Ayudante: falta el SID del instalador; se omite el servicio."
        Goto StarSeed_InstallService_Done
    ${EndIf}

    ; Verificar si ya existe
    Call StarSeed_CheckServiceExists
    ${If} $STARSEED_SERVICE_EXISTS == "1"
        ; Detener y eliminar servicio existente
        Call StarSeed_StopService
        nsExec::ExecToLog 'sc.exe delete "${STARSEED_SERVICE_NAME}"'
        Pop $R0
        Sleep 2000
    ${EndIf}

    ; Crear el servicio (LocalSystem por defecto, arranque automático)
    ; sc.exe create nombre binPath= "ruta" DisplayName= "nombre" start= auto
    nsExec::ExecToLog 'sc.exe create "${STARSEED_SERVICE_NAME}" binPath= "${STARSEED_AYUDANTE_EXE}" DisplayName= "StarSeed Ayudante" start= auto'
    Pop $R0
    ${If} $R0 != "0"
        ; Sin cuadros de mensaje: el instalador puede correr en modo pasivo (actualizaciones).
        DetailPrint "Ayudante: no se pudo crear el servicio (código $R0); la app funciona sin él."
        Goto StarSeed_InstallService_Done
    ${EndIf}

    ; Configurar recuperación: reiniciar en fallo (cada 60s, reset a 24h)
    nsExec::ExecToLog 'sc.exe failure "${STARSEED_SERVICE_NAME}" reset= 86400 actions= restart/60000/restart/60000/restart/60000'
    Pop $R0

    ; Iniciar el servicio
    Call StarSeed_StartService
    Goto StarSeed_InstallService_Done

    StarSeed_InstallService_SinAyudante:
    DetailPrint "Ayudante: ${STARSEED_AYUDANTE_EXE} no está empaquetado; se omite el servicio (la app funciona sin él)."

    StarSeed_InstallService_Done:
    Pop $R2
    Pop $R1
    Pop $R0
FunctionEnd

; ─── Función: Iniciar el servicio ───
Function StarSeed_StartService
    Push $R0
    nsExec::ExecToLog 'sc.exe start "${STARSEED_SERVICE_NAME}"'
    Pop $R0
    ; sc start devuelve 0 si éxito, 1056 si ya está corriendo
    ${If} $R0 != "0" ${AndIf} $R0 != "1056"
        DetailPrint "Advertencia: sc start devolvió código $R0"
    ${EndIf}
    Pop $R0
FunctionEnd

; ─── Función: Detener el servicio ───
Function StarSeed_StopService
    Push $R0
    Push $R1
    nsExec::ExecToLog 'sc.exe stop "${STARSEED_SERVICE_NAME}"'
    Pop $R0
    ; Esperar a que se detenga (máx 10s)
    StrCpy $R1 0
    StarSeed_StopService_Wait:
    Sleep 500
    Call StarSeed_CheckServiceRunning
    ${If} $STARSEED_SERVICE_RUNNING == "0"
        Goto StarSeed_StopService_Done
    ${EndIf}
    IntOp $R1 $R1 + 1
    ${If} $R1 < 20
        Goto StarSeed_StopService_Wait
    ${EndIf}
    StarSeed_StopService_Done:
    Pop $R1
    Pop $R0
FunctionEnd

; ─── Función: Desinstalar el servicio ───
Function StarSeed_UninstallService
    Push $R0
    Push $R1

    Call StarSeed_CheckServiceExists
    ${If} $STARSEED_SERVICE_EXISTS == "1"
        Call StarSeed_StopService
        nsExec::ExecToLog 'sc.exe delete "${STARSEED_SERVICE_NAME}"'
        Pop $R0
        ${If} $R0 != "0"
            DetailPrint "Advertencia: sc delete devolvió código $R0"
        ${EndIf}
        Sleep 1000
    ${Else}
        DetailPrint "Servicio ${STARSEED_SERVICE_NAME} no existe, nada que desinstalar."
    ${EndIf}

    ; Borrar el binario del ayudante aunque el NSIS no lo haya instalado con File.
    Delete "${STARSEED_AYUDANTE_EXE}"
    ; Borrar el SID y la ruta de la app: el siguiente instalador los vuelve a escribir.
    ${If} ${RunningX64}
        SetRegView 64
    ${EndIf}
    DeleteRegKey HKLM "${STARSEED_REG_KEY}"
    SetRegView Default

    Pop $R1
    Pop $R0
FunctionEnd

; ─── Funciones del desinstalador (el contexto `un.` no puede llamar a las del instalador) ───
Function un.StarSeed_CheckServiceRunning
    Push $R0
    Push $R1
    Push $R2
    ClearErrors
    nsExec::ExecToStack 'sc.exe query "${STARSEED_SERVICE_NAME}"'
    Pop $R0
    Pop $R1
    ${UnStrStr} $R2 $R1 "RUNNING"
    ${If} $R0 == "0" ${AndIf} $R2 != ""
        StrCpy $STARSEED_SERVICE_RUNNING "1"
    ${Else}
        StrCpy $STARSEED_SERVICE_RUNNING "0"
    ${EndIf}
    Pop $R2
    Pop $R1
    Pop $R0
FunctionEnd

Function un.StarSeed_StopService
    Push $R0
    Push $R1
    nsExec::ExecToLog 'sc.exe stop "${STARSEED_SERVICE_NAME}"'
    Pop $R0
    StrCpy $R1 0
    un_StarSeed_StopService_Wait:
    Sleep 500
    Call un.StarSeed_CheckServiceRunning
    ${If} $STARSEED_SERVICE_RUNNING == "0"
        Goto un_StarSeed_StopService_Done
    ${EndIf}
    IntOp $R1 $R1 + 1
    ${If} $R1 < 20
        Goto un_StarSeed_StopService_Wait
    ${EndIf}
    un_StarSeed_StopService_Done:
    Pop $R1
    Pop $R0
FunctionEnd

Function un.StarSeed_UninstallService
    Push $R0
    ClearErrors
    nsExec::ExecToLog 'sc.exe query "${STARSEED_SERVICE_NAME}"'
    Pop $R0
    ${If} $R0 == "0"
        Call un.StarSeed_StopService
        nsExec::ExecToLog 'sc.exe delete "${STARSEED_SERVICE_NAME}"'
        Pop $R0
        ${If} $R0 != "0"
            DetailPrint "Advertencia: sc delete devolvió código $R0"
        ${EndIf}
        Sleep 1000
    ${Else}
        DetailPrint "Servicio ${STARSEED_SERVICE_NAME} no existe, nada que desinstalar."
    ${EndIf}

    ; Borrar el binario del ayudante aunque el NSIS no lo haya instalado con File.
    Delete "${STARSEED_AYUDANTE_EXE}"
    ; Borrar el SID y la ruta de la app: el siguiente instalador los vuelve a escribir.
    ; Misma vista de 64 bits que usa el servicio para leer el SID del pipe.
    ${If} ${RunningX64}
        SetRegView 64
    ${EndIf}
    DeleteRegKey HKLM "${STARSEED_REG_KEY}"
    SetRegView Default
    Pop $R0
FunctionEnd
; ─── Enganche Tauri 2 (bundle.windows.nsis.installerHooks) ───
; Tauri inserta estos macros en el instalador/desinstalador generado.
!macro NSIS_HOOK_POSTINSTALL
    ; Instalar el servicio solo si ayudante.exe está empaquetado (perMachine, ya elevado).
    Call StarSeed_InstallService
!macroend

!macro NSIS_HOOK_PREUNINSTALL
    ; Parar y borrar el servicio ANTES de que el NSIS borre los archivos,
    ; para no dejar un .exe bloqueado por el servicio en ejecución.
    Call un.StarSeed_UninstallService
!macroend

; ─── Secciones opcionales para plantillas NSIS propias ───
!macro STARSEED_SERVICE_SECTION
    Section "StarSeed Ayudante (servicio Windows)" SecStarSeedService
        SectionIn RO
        Call StarSeed_InstallService
    SectionEnd
!macroend

!macro STARSEED_SERVICE_UNSECTION
    Section "Uninstall StarSeed Ayudante" SecStarSeedServiceUn
        Call un.StarSeed_UninstallService
    SectionEnd
!macroend