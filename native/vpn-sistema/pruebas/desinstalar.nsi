; Comprueba que el gancho del desinstalador (abrir-con.nsh) compila con lo que da la plantilla de Tauri. No instala nada.
Unicode true
!include LogicLib.nsh
!include FileFunc.nsh
Name prueba
OutFile "/tmp/prueba-vpn.exe"
InstallDir "$PROGRAMFILES64\prueba"
Var UpdateMode
!define BUNDLEID "app.starseed.os"
!define MAINBINARYNAME "starseed-native"
!include "../../src-tauri/windows/abrir-con.nsh"
Section
  StrCpy $UpdateMode 0
  WriteUninstaller "$INSTDIR\u.exe"
SectionEnd
Section Uninstall
  StrCpy $UpdateMode 0
  !insertmacro NSIS_HOOK_PREUNINSTALL
  !insertmacro NSIS_HOOK_POSTUNINSTALL
SectionEnd
