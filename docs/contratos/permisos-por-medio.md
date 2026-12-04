# Contrato · Permisos completos por medio (PRM1119 · parte 1 de 3)

> **Tarea:** `PRM1119B-d1` · **Ola:** `PRM1119` · **Fecha:** 2026-11-21 · **Estado:** contrato; esta
> parte **no escribe código de producto**. La parte 2 escribe `src/lib/permisos/matriz.ts` y sus
> pruebas; la parte 3 abre la cola por medio en `starseed_memory_root/olas/`.
>
> **Pedido de Alex (19-11):** revisar los permisos completos de **todos** los sistemas —macOS,
> Android, Linux, Windows, iOS, navegadores web, terminal y cualquier medio donde se use StarSeed
> OS— y pedirlos desde la instalación o al abrir la app cuando se detecte que faltan, **salvo los
> que la persona haya denegado a mano**. Nunca se concede nada por la persona.
>
> **Base leída:** `AUDITORIA-PRM.md`; `architecture/permisos-y-control-del-dispositivo.md` (§1, §2,
> §5); `architecture/permisos-enlaces-directos.md`; `src/lib/nativa/permisos-registro.ts`;
> `src/lib/nativa/permisos-enlaces.ts`; `src/lib/permisos/{contrato,permission-engine}.ts`;
> `src/lib/aurora/senses/request-permission.ts`; `native/src-tauri/src/permisos_sistema.rs`;
> `native/src-tauri/Info.plist`; y `memory/diseno/{identidades,armonia,referencias}.md`.

## 0 · Convenciones y límites honestos

- **[verificado]**: leído en el código de este repositorio (`archivo:línea`). **[conocimiento]**:
  se sabe de fuera y **hay que medirlo en un aparato** antes de prometerlo. **[por medir]**: ni
  siquiera hay una implementación en este árbol.
- **Este documento no sustituye** el contrato de referencia `architecture/permisos-y-control-del-
  dispositivo.md`; lo ordena **por medio** y fija la regla de «falta» frente a «denegado a mano».
  Donde ambos discrepen, manda el contrato de referencia y se corrige este.
- **iOS:** hoy no hay app nativa publicada; iPhone/iPad usan la PWA o el navegador
  (`architecture/apps-nativas-segundo-pleno.md`: «Sin app nativa»). Lo de iOS en la matriz es
  **[conocimiento]/[por medir]**, no una promesa. Lo mismo vale para una futura app Tauri iOS:
  necesita su `Info.ios.plist` y sus pruebas en aparato.
- **Terminal:** no es una app con diálogos de permiso. Sus permisos son del **sistema** (TCC,
  grupos, udev, polkit, firewall) y se conceden a la persona, al binario o al servicio, no al
  código de StarSeed. El terminal **hereda** el permiso del proceso padre; por eso un servicio de
  launchd con `zsh` como primer argumento puede leer la carpeta y no su contenido
  (`metagenesis.md` §💠, trampa 4).
- **Nada de este documento concede nada.** Abrir una pantalla de Ajustes deja el interruptor en
  manos de la persona. Escribir en TCC.db, usar `tccutil`, `pm grant`, `appops set`, pulsar
  diálogos por guion o perfiles MDM/PPPC está prohibido (contrato §1; prueba
  `src/lib/nativa/__tests__/permisos-registro.test.ts` › «nada de la app se autoconcede»).

## 1 · Vocabulario de estado (el mismo en todos los medios)

| Estado | Qué significa | Qué hace StarSeed |
|---|---|---|
| `concedido` | El sistema confirma que el permiso está dado. | No vuelve a pedirlo; lo muestra como listo. |
| `falta` | El sistema no lo tiene y **no consta** que la persona lo haya negado. | Lo pide **solo si es útil** y en el momento justo. |
| `denegado-a-mano` | La persona lo negó o lo revocó expresamente. | **No lo vuelve a pedir solo**; lo muestra con «Abrir ajustes» si hay enlace. |
| `por-uso` | El sistema pregunta **cada vez** que se usa; no existe una concesión previa. | No lo pide al abrir: lo pide al usarlo, en el gesto de la persona. |
| `no-aplica` | Ese medio no pide ese permiso (lo da, lo declara o no lo tiene). | Lo dice; no abre una pantalla que no existe. |
| `no-disponible` | El medio no soporta la capacidad (navegador sin File System Access, Android WebView sin `getDisplayMedia`…). | Lo dice y ofrece la alternativa real. |
| `desconocido` | El sistema **no deja leer** el estado (macOS Accesibilidad, red local, disco completo; Windows micro/cámara; iOS red local). | Se trata como `falta` **solo si no hay constancia de negativa**; si la hay, `denegado-a-mano`. |

**Regla de oro de la distinción:** `desconocido` **nunca** se convierte en `denegado-a-mano` por
sospecha. Para pasar de uno a otro hace falta **evidencia**: o el sistema lo dice, o consta que
la persona ya vio el aviso y aun así no hay concesión, o consta que antes estaba concedido y ahora
no. Sin evidencia, es `falta` y se puede pedir una vez.

## 2 · Matriz permiso × medio

La tabla siguiente resume, para cada medio, los 12 permisos canónicos del OS, cómo se detectan,
cómo se piden, si hay enlace directo a Ajustes y cómo distinguir «falta» de «denegado a mano».

### 2.1 macOS (app nativa Tauri / PWA en Safari)

| Permiso | Detección | Solicitud | Ajustes directos | «falta» vs «denegado a mano» |
|---|---|---|---|---|
| **Micrófono** | `AVCaptureDevice.authorizationStatus` → `authorized`/`denied`/`notDetermined` | `al-abrir` (aviso del sistema via WebKit/Info.plist) | `x-apple.systempreferences:com.apple.preference.security?Privacy_Microphone` | `denied` = denegado a mano; `notDetermined` = falta |
| **Cámara** | `AVCaptureDevice.authorizationStatus` (video) | `al-abrir` (aviso via WebKit) | `x-apple.systempreferences:com.apple.preference.security?Privacy_Camera` | `denied` = denegado a mano; `notDetermined` = falta |
| **Pantalla** | `CGPreflightScreenCaptureAccess()` (sí/no) | `panel` (primer aviso con `CGRequestScreenCaptureAccess`, después solo en Ajustes) | `x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture` | Si antes constaba concedido y ahora `false` = denegado a mano; si nunca se pidió = falta |
| **Accesibilidad** | `AXIsProcessTrusted()` (vivo) | `panel` (aviso una vez con `AXIsProcessTrustedWithOptions({kAXTrustedCheckOptionPrompt: true})`, después solo en Ajustes) | `x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility` | **No distingue** negado de nunca preguntado: si `false` y ya se mostró aviso (`yaPedido`) = denegado a mano; si `false` y sin aviso = falta |
| **Ubicación** | `CLLocationManager.authorizationStatus()` | `por-uso` (solo al pulsar «Usar mi ubicación») | `x-apple.systempreferences:com.apple.preference.security?Privacy_LocationServices` | `denied` = denegado a mano; `notDetermined` = falta; `restricted` = no-disponible |
| **Bluetooth** | `CBManager.authorization` (`.allowedAlways`/`.denied`/`.restricted`) | `al-abrir` (aviso al arrancar CoreBluetooth) | `x-apple.systempreferences:com.apple.preference.security?Privacy_Bluetooth` | `denied` = denegado a mano; `restricted` = no-disponible; otro = falta |
| **Red local** | **No hay API de lectura** (macOS 15+) | `al-abrir` (aviso al primer multicast/local) | `x-apple.systempreferences:com.apple.preference.security?Privacy_LocalNetwork` **[por medir]** | **Siempre `desconocido`**; se deduce por si la malla local responde. Si antes funcionaba y ahora no = denegado a mano |
| **Notificaciones** | Plugin notificaciones: `isPermissionGranted()` (parcial) | `al-abrir` (aviso del sistema) | `x-apple.systempreferences:com.apple.preference.notifications` | El plugin **no distingue** negado de sin preguntar: si `false` y ya se pidió = denegado a mano; si `false` y sin pedir = falta |
| **Segundo plano** | `fondo_estado.arranque_con_sistema` (plugin autostart) | `al-abrir` (plugin crea LaunchAgent; macOS avisa «Ítem de fondo añadido») | `x-apple.systempreferences:com.apple.LoginItems-Settings.extension` | Si `false` y persona lo vio = denegado a mano; si `false` y no lo vio = falta |
| **Archivos** | **No hay API** (selector de carpetas concede por uso) | `por-uso` (selector nativo `NSOpenPanel`/`dialog:open`) | `x-apple.systempreferences:com.apple.preference.security?Privacy_FilesAndFolders` | **Siempre `desconocido`** hasta que se usa el selector. Si se negó selector = denegado a mano |
| **Entrada virtual** | **No hay API pública** (Monitorización de entrada: `IOHIDCheckAccess`) | `panel` (aviso una vez con `IOHIDRequestAccess`, después solo Ajustes) | `x-apple.systempreferences:com.apple.preference.security?Privacy_ListenEvent` | Si `false` y aviso ya mostrado = denegado a mano; si `false` sin aviso = falta |
| **Energía** | `IOPMAssertion` / `NSProcessInfo.thermalState` (solo lectura) | `nada` (no se pide) | — | `no-aplica` (solo lectura de estado) |

### 2.2 Android (app nativa Tauri / APK firmada)

| Permiso | Detección | Solicitud | Ajustes directos | «falta» vs «denegado a mano» |
|---|---|---|---|---|
| **Micrófono** | `Context.checkSelfPermission(RECORD_AUDIO)` | `al-abrir` (aviso runtime; 2 negativas = ya no pregunta) | Ficha de la app → Permisos → Micrófono (`android.settings.APPLICATION_DETAILS_SETTINGS`) | `PERMISSION_DENIED` + `shouldShowRequestPermissionRationale == false` = denegado a mano; `PERMISSION_DENIED` + `true` = falta |
| **Cámara** | `Context.checkSelfPermission(CAMERA)` | `al-abrir` (aviso runtime) | Ficha de la app → Permisos → Cámara | Igual que micrófono |
| **Pantalla** | **No se puede leer antes** (`MediaProjection` pide confirmación cada sesión) | `por-uso` (`MediaProjectionManager.createScreenCaptureIntent()` cada vez) | **No hay pantalla persistente** (Android 14+ token de una sesión) | **Siempre `por-uso`**; no existe estado previo |
| **Accesibilidad** | `AccessibilityManager.getEnabledAccessibilityServiceList()` contiene nuestro servicio | `panel` (`ACTION_ACCESSIBILITY_SETTINGS`; Android 13+ fuera de Play: antes «Permitir ajustes restringidos») | `android.settings.ACCESSIBILITY_SETTINGS` | Si servicio no está en lista = denegado a mano (la persona fue a Ajustes y lo quitó o no lo activó); si nunca se abrió = falta |
| **Ubicación** | `Context.checkSelfPermission(ACCESS_FINE_LOCATION/COARSE_LOCATION)` | `por-uso` (solo al pulsar «Usar mi ubicación») | Ficha de la app → Permisos → Ubicación | Igual que micrófono; Android 12+ permite «aproximada» |
| **Bluetooth** | `BluetoothAdapter.isEnabled()` + permisos `BLUETOOTH_SCAN/CONNECT/ADVERTISE` (12+) / `NEARBY_WIFI_DEVICES` (13+) | `al-abrir` (aviso runtime) | Ficha de la app → Permisos → Dispositivos cercanos | Igual que micrófono |
| **Red local** | **Nada hoy** (Android 16 anuncia protección opcional) | `nada` | — | `no-aplica` |
| **Notificaciones** | `NotificationManagerCompat.areNotificationsEnabled()` (13+) | `al-abrir` (aviso `POST_NOTIFICATIONS`) | `android.settings.APP_NOTIFICATION_SETTINGS` | `false` = denegado a mano (el sistema no vuelve a preguntar tras 2 negativas); `true` = concedido |
| **Segundo plano** | Servicio en primer plano `connectedDevice`/`dataSync` + `RECEIVE_BOOT_COMPLETED` | `declaracion` (manifiesto) + exención batería (`REQUEST_IGNORE_BATTERY_OPTIMIZATIONS` = `aviso`) | Ficha → Batería → Sin restricciones (`android.settings.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS`) | Exención batería: diálogo del sistema → `denegado` = denegado a mano; servicio: `declaracion` = `no-aplica` |
| **Archivos** | `Environment.isExternalStorageManager` (11+) | `panel` (`ACTION_MANAGE_APP_ALL_FILES_ACCESS_PERMISSION`) | Ficha → Archivos y multimedia → Todos los archivos | `false` = denegado a mano; `true` = concedido |
| **Entrada virtual** | **No hay API** (superposición `SYSTEM_ALERT_WINDOW` = `Settings.canDrawOverlays`) | `panel` (`ACTION_MANAGE_OVERLAY_PERMISSION`) | `android.settings.action.MANAGE_OVERLAY_PERMISSION` | `false` = denegado a mano; `true` = concedido |
| **Energía** | `PowerManager.isIgnoringBatteryOptimizations` + `BatteryManager` / `PowerManager.getThermalHeadroom` (solo lectura) | `aviso` (exención batería) / `nada` (lectura capacidades) | Ficha → Batería → Sin restricciones | Exención: `false` = denegado a mano; capacidades: `no-aplica` |

### 2.3 Linux (Tauri + WebKitGTK / AppImage)

| Permiso | X11 | Wayland | Solicitud | Ajustes directos | «falta» vs «denegado a mano» |
|---|---|---|---|---|---|
| **Micrófono** | WebKitGTK decide por origen (`permisos_medios.rs`) | Igual (PipeWire + portal Camera en Flatpak) | `por-uso` (WebKitGTK pregunta) | **No hay** (portal del escritorio) | WebKitGTK concede/deniega por origen: no hay estado persistente legible = `desconocido` |
| **Cámara** | WebKitGTK decide por origen | Igual | `por-uso` | **No hay** | Igual que micrófono |
| **Pantalla** | **Nada** (cualquier cliente X11 lee) | Portal `org.freedesktop.portal.ScreenCast` (selector cada sesión, *restore token*) | `por-uso` (portal) | **No hay** (portal) | Wayland: portal pregunta cada vez = `por-uso`; X11: `no-aplica` |
| **Accesibilidad** | **Nada** (XTest / enigo) | Portal `RemoteDesktop` (pregunta cada sesión); enigo **no funciona** salvo libei experimental | `por-uso` (portal) | **No hay** | Wayland: `por-uso`; X11: `no-aplica` |
| **Ubicación** | **Nada nativo** (mapa usa navegador) | Igual | `por-uso` (navegador) | **No hay** | `desconocido` |
| **Bluetooth** | BlueZ D-Bus (polkit si empareja) | Igual | `nada` (API disponible) | **No hay** | `no-aplica` |
| **Red local** | Nada (NetworkManager D-Bus) | Igual | `nada` | **No hay** | `no-aplica` |
| **Notificaciones** | Nada (libnotify / dbus) | Igual | `nada` | **No hay** | `no-aplica` |
| **Segundo plano** | `.desktop` en `~/.config/autostart` | Portal `Background` (Flatpak) | `declaracion` (archivo `.desktop`) | **No hay** | `no-aplica` |
| **Archivos** | Selector nativo / portal `FileChooser` | Portal `FileChooser` (Flatpak) | `por-uso` (selector) | **No hay** | `desconocido` hasta uso |
| **Entrada virtual** | XTest (enigo) | Portal `RemoteDesktop` (pregunta) / libei | `por-uso` | **No hay** | Wayland: `por-uso`; X11: `no-aplica` |
| **Energía** | `UPower` / `/sys/class/power_supply` / `thermal_zone` (lectura) | Igual | `nada` | **No hay** | `no-aplica` |

**Nota crítica Linux:** WebKitGTK trae `MediaStream` y `WebRTC` **apagados** por defecto.
`permisos_medios.rs:encender_medios_linux()` los enciende en la ventana principal. Para WebRTC fluido
hacen falta paquetes del sistema: `gstreamer1.0-plugins-base`, `gstreamer1.0-plugins-good`,
`gstreamer1.0-plugins-bad`, `gstreamer1.0-nice` (ver `permisos_medios.rs:ELEMENTOS_WEBRTC` y
`webrtc_linux_estado`). Sin ellos, `getUserMedia` va pero `RTCPeerConnection` no conecta (voz/vídeo
por canal de datos ADPCM/JPEG).

### 2.4 Windows 10/11 (app de escritorio sin empaquetar / Tauri)

| Permiso | Detección | Solicitud | Ajustes directos | «falta» vs «denegado a mano» |
|---|---|---|---|---|
| **Micrófono** | **No se lee** (solo intentándolo: `IAudioClient` falla) | `por-uso` (permitido salvo interruptor global «Permitir apps de escritorio») | `ms-settings:privacy-microphone` | **Siempre `desconocido`**; si falla al usar y la persona apagó el interruptor global = denegado a mano |
| **Cámara** | **No se lee** | `por-uso` (permitido salvo interruptor global) | `ms-settings:privacy-webcam` | Igual que micrófono |
| **Pantalla** | **Nada** (Graphics Capture muestra borde amarillo) | `nada` (cualquier app captura) | — | `no-aplica` |
| **Accesibilidad** | **No se lee** (`SendInput` funciona salvo UIPI/UAC) | `nada` (no pide permiso; `uiAccess=true` exige firma e instalación en Program Files) | — | `no-aplica` (salvo ventanas elevadas) |
| **Ubicación** | **No se lee** (mapa usa navegador; Win32 API WLAN 24H2 pide «Ubicación») | `por-uso` (navegador / API WLAN) | `ms-settings:privacy-location` | **Siempre `desconocido`** |
| **Bluetooth** | WinRT `Radio` API (sí/no) | `nada` (apps de escritorio no piden) | `ms-settings:bluetooth` | `no-aplica` |
| **Red local** | **No se lee** (Firewall pregunta primera vez que escucha) | `por-uso` (Firewall: elegir «Redes privadas») | — | `desconocido` hasta primer escucha |
| **Notificaciones** | **No se lee** (activadas por defecto) | `nada` | `ms-settings:notifications` | `no-aplica` |
| **Segundo plano** | Autostart (registro / Task Scheduler) | `al-abrir` (app lo activa) | `ms-settings:startupapps` | Si `false` y persona lo vio = denegado a mano; si `false` y no = falta |
| **Archivos** | **Nada** (acceso total al disco) | `por-uso` (selector / drag-drop) | — | `desconocido` |
| **Entrada virtual** | **Nada** (`SendInput` funciona salvo UIPI) | `nada` | — | `no-aplica` |
| **Energía** | `PowerGetActiveScheme` / `CallNtPowerInformation` (lectura) | `nada` | — | `no-aplica` |

### 2.5 iOS / iPadOS (PWA en Safari / futura app Tauri) — **[conocimiento]/[por medir]**

| Permiso | Detección | Solicitud | Ajustes directos | «falta» vs «denegado a mano» |
|---|---|---|---|---|
| **Micrófono** | `AVFoundation` / `AVAudioSession` (`AVAudioSession.sharedInstance().recordPermission`) | `al-abrir` (aviso Safari/PWA) | `App-Prefs:root=Privacy&path=Microphone` | `denied` = denegado a mano; `undetermined` = falta |
| **Cámara** | `AVCaptureDevice.authorizationStatus` | `al-abrir` | `App-Prefs:root=Privacy&path=Camera` | Igual que micrófono |
| **Pantalla** | **No hay** `getDisplayMedia` en Safari iOS (solo `getUserMedia` cámara) | `por-uso` (si llega a existir) | — | `no-disponible` |
| **Accesibilidad** | **No hay API** para apps normales (solo apps de accesibilidad firmadas) | `panel` (solo apps de accesibilidad) | `App-Prefs:root=Accessibility` | `no-aplica` para app normal |
| **Ubicación** | `CLLocationManager.authorizationStatus()` | `por-uso` (al usar mapa) | `App-Prefs:root=Privacy&path=LocationServices` | `denied` = denegado a mano; `notDetermined` = falta |
| **Bluetooth** | `CBCentralManager.authorization` (`.allowedAlways`/`.denied`) | `al-abrir` (aviso al usar CoreBluetooth) | `App-Prefs:root=Privacy&path=Bluetooth` | `denied` = denegado a mano |
| **Red local** | **No hay API** para apps normales (solo apps con entitlement especial) | `por-uso` / `nada` | — | `no-aplica` / `no-disponible` |
| **Notificaciones** | `UNUserNotificationCenter.current().getNotificationSettings()` | `al-abrir` (aviso) | `App-Prefs:root=Notifications` | `denied` = denegado a mano |
| **Segundo plano** | `UIApplication.shared.backgroundRefreshStatus` | `declaracion` (Background Modes entitlement) | `App-Prefs:root=General&path=BackgroundAppRefresh` | `denied` / `restricted` = denegado a mano |
| **Archivos** | File System Access **no existe** en iOS Safari | `por-uso` (document picker `UIDocumentPickerViewController`) | — | `no-disponible` (File System Access) / `por-uso` (picker) |
| **Entrada virtual** | **No existe** | `nada` | — | `no-aplica` |
| **Energía** | `UIDevice.batteryLevel` / `ProcessInfo.thermalState` (lectura) | `nada` | — | `no-aplica` |

### 2.6 Navegador web (PWA / página en Chrome, Firefox, Safari, Edge)

| Permiso | Detección (Permissions API) | Solicitud | Ajustes directos | «falta» vs «denegado a mano» |
|---|---|---|---|---|
| **Micrófono** | `navigator.permissions.query({name:'microphone'})` → `state` | `al-abrir` (aviso del navegador) | Chrome: `chrome://settings/content/microphone` / Firefox: `about:preferences#privacy` / Safari: Ajustes del sistema | `denied` = denegado a mano; `prompt` = falta |
| **Cámara** | `navigator.permissions.query({name:'camera'})` | `al-abrir` | Chrome: `chrome://settings/content/camera` / Firefox: `about:preferences#privacy` | Igual que micrófono |
| **Pantalla** | `navigator.permissions.query({name:'display-capture'})` (no en todos) | `por-uso` (`getDisplayMedia` pregunta cada vez) | Chrome: `chrome://settings/content/screenCapture` | `denied` = denegado a mano; `prompt` / sin API = `por-uso` |
| **Accesibilidad** | **No hay Permissions API** | `nada` | — | `no-aplica` |
| **Ubicación** | `navigator.permissions.query({name:'geolocation'})` | `por-uso` (al usar mapa) | Chrome: `chrome://settings/content/location` | `denied` = denegado a mano; `prompt` = falta |
| **Bluetooth** | `navigator.permissions.query({name:'bluetooth'})` (experimental) | `por-uso` (`navigator.bluetooth.requestDevice()`) | Chrome: `chrome://settings/content/bluetooth` | `denied` = denegado a mano; `prompt` = falta |
| **Red local** | **No hay Permissions API** (Chrome: `navigator.permissions.query({name:'local-network'})` experimental) | `por-uso` / `nada` | — | `desconocido` / `no-aplica` |
| **Notificaciones** | `Notification.permission` (`default`/`granted`/`denied`) | `al-abrir` (aviso) | Chrome: `chrome://settings/content/notifications` | `denied` = denegado a mano; `default` = falta |
| **Segundo plano** | `navigator.permissions.query({name:'background-fetch'})` / Service Worker | `nada` / `declaracion` (SW) | — | `no-aplica` para PWA básica |
| **Archivos** | `navigator.permissions.query({name:'file-system-access'})` (File System Access API) | `por-uso` (`showOpenFilePicker`/`showDirectoryPicker`) | Chrome: `chrome://settings/content/fileSystemAccess` | `denied` = denegado a mano; `prompt` = falta |
| **Entrada virtual** | **No hay** (Virtual Keyboard API / Input Device capabilities = solo lectura) | `nada` | — | `no-aplica` |
| **Energía** | `navigator.getBattery()` / `navigator.deviceMemory` (solo lectura) | `nada` | — | `no-aplica` |

### 2.7 Terminal (CLI / servicio launchd / systemd / SSH)

| Permiso | Detección | Solicitud | Ajustes directos | «falta» vs «denegado a mano» |
|---|---|---|---|---|
| **Micrófono** | Hereda del proceso padre / TCC del binario | `nada` (se concede al binario/servicio) | TCC del sistema (macOS) / grupos `audio` (Linux) | `no-aplica` para el código de StarSeed |
| **Cámara** | Hereda / TCC / grupo `video` | `nada` | TCC / grupo `video` | `no-aplica` |
| **Pantalla** | Hereda / TCC (`ScreenCapture`) | `nada` | TCC | `no-aplica` |
| **Accesibilidad** | Hereda / TCC (`Accessibility`) | `nada` | TCC | `no-aplica` |
| **Ubicación** | Hereda / CoreLocation del proceso | `nada` | TCC | `no-aplica` |
| **Bluetooth** | Hereda / BlueZ D-Bus / polkit | `nada` | polkit / grupos | `no-aplica` |
| **Red local** | Hereda / firewall / capabilities (`CAP_NET_BIND_SERVICE`, `CAP_NET_RAW`) | `nada` | firewall / capabilities | `no-aplica` |
| **Notificaciones** | Hereda / `notify-send` / D-Bus | `nada` | — | `no-aplica` |
| **Segundo plano** | `systemd` / `launchd` / `nohup` / `disown` | `nada` (config del servicio) | `systemctl` / `launchctl` | `no-aplica` |
| **Archivos** | Permisos POSIX (usuario/grupo/otros) + ACL + capabilities | `nada` | `chmod`/`chown`/`setfacl` | `no-aplica` |
| **Entrada virtual** | `uinput` / `uhid` / grupo `input` | `nada` | `udev` rules / grupo `input` | `no-aplica` |
| **Energía** | Lectura `/sys` / `pmset` / `powercfg` | `nada` | — | `no-aplica` |

**Resumen terminal:** el terminal **no tiene diálogos de permiso**. Lo que el código de StarSeed hace en
terminal (scripts, daemon, CLI) **hereda** los permisos del proceso que lo lanza. La persona concede
esos permisos al binario, al servicio o al usuario, no a StarSeed. Por eso no aparece en la matriz
de `matriz.ts` (devuelve `{}` para `terminal`).

## 3 · Reglas de la tarea (lo que implementa `matriz.ts`)

1. **Al instalar y al abrir:** se ejecuta `planDeApertura(medio, estados, "instalar")` y
   `planDeApertura(medio, estados, "abrir")`. Devuelve para cada permiso su estado y la acción:
   `pedir`, `abrir-ajustes`, `por-uso`, `listo`, `nada`.
2. **Lo que falta y el medio permite preguntar** (`solicitud` ∈ `{al-instalar, al-abrir}` y
   `estado === "falta"`) → acción `pedir`. Se pide **de uno en uno** (macOS pisa avisos simultáneos).
3. **Lo denegado a mano** (`estado === "denegado-a-mano"`) → **nunca** vuelve a `pedir`. Si
   `ajustes === true` → acción `abrir-ajustes`; si `false` → `nada`.
4. **Lo por uso** (`solicitud === "por-uso"` o `estado === "por-uso"`) → al abrir: `por-uso` (no
   se pide); en el gesto de uso (`momento === "uso"`): `pedir`.
5. **Lo que el medio no contempla** (`deteccion === "no-aplica"`) → `nada`.
6. **Lo ilegible sin evidencia** (`deteccion === "no-legible"` y `estado === "desconocido"`) → se
   trata como `falta` **una sola vez**; si la persona lo niega o no concede, pasa a
   `denegado-a-mano` o `desconocido` según el medio.
7. **Nunca se concede nada por la persona.** Abrir Ajustes deja el interruptor en sus manos.

## 4 · Enlace a `matriz.ts`

- Tipos exportados: `Medio`, `Permiso`, `Deteccion`, `Solicitud`, `Estado`, `Accion`, `Momento`,
  `Celda`, `Lectura`, `FilaPlan`.
- Funciones puras: `celdaDe`, `permisosDe`, `mediosDe`, `estadoInicial`, `estadoDesdeLectura`,
  `decidir`, `planDeApertura`, `aPedir`, `aAjustes`.
- Constante: `PISTA_DENEGADO` (frase corta por medio para enseñar bajo «Denegado: se cambia en
  Ajustes»).
- Contrato vivo: `docs/contratos/permisos-por-medio.md` (este archivo) ↔ `src/lib/permisos/matriz.ts`
  ↔ tests en `src/lib/permisos/__tests__/matriz.test.ts`.

## 5 · Próximos pasos (cola por medio)

La parte 3 crea `starseed_memory_root/olas/cola-permisos-por-medio-1119.json` con 3–6 tareas,
una por medio (macOS, Android, Linux, Windows, navegador, terminal), cada una para cablear la
matriz en el ejecutor nativo (`permisos-inicio-ejecutor.ts`), la UI (`asistente-permisos.tsx`) y
el nativo (`permisos_sistema.rs` / Kotlin / `permisos_medios.rs`).