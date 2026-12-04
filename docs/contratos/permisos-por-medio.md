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

## 2 · Tipos de detección y solicitud

### 2.1 Detección (`deteccion`)

| Código | Qué significa | Ejemplos |
|---|---|---|
| `api` | El sistema expone una API fiable para leer el estado actual. | `navigator.permissions.query`, `AVFoundation`, `checkSelfPermission` |
| `indirecta` | No hay lectura directa; se deduce por uso o por capability declarada. | Bluetooth en Linux, segundo plano en macOS, energía en Android |
| `no-legible` | El sistema **tiene** el permiso pero **no deja leer** su estado. | macOS Accesibilidad/Red local/Disco completo; Windows micrófono/cámara; iOS red local |
| `no-aplica` | Ese medio no pide ese permiso. | Terminal no pide micrófono; navegador no pide accesibilidad |

### 2.2 Solicitud (`solicitud`)

| Código | Cuándo permite el medio pedirlo | Quién lo inicia |
|---|---|---|
| `al-instalar` | Durante la instalación del paquete nativo (capability en manifiesto). | El instalador / la tienda |
| `al-abrir` | Al arrancar la app, antes de que la persona use la función. | StarSeed (diálogo nativo) |
| `por-uso` | Solo en el gesto que necesita el permiso; no hay concesión previa. | StarSeed (en el botón/acción) |
| `panel` | Solo desde Ajustes del sistema; la app **no** puede mostrar el diálogo. | La persona (StarSeed abre Ajustes) |
| `declaracion` | Se declara en el manifiesto; el sistema la concede o no al instalar. | El instalador |
| `nada` | El medio no permite pedirlo (ni la app ni la persona desde la app). | — |

### 2.3 Ajustes (`ajustes`)

`true` si existe una pantalla de Ajustes del sistema a la que se puede enviar a la persona
(enlace `app-settings:` o deep link del OS). `false` si no hay pantalla o no se puede abrir.

## 3 · Matriz permiso × medio

La matriz completa vive en `src/lib/permisos/matriz.ts` (función `celdaDe`). Aquí se documenta
por medio para lectura humana. Cada celda: `detección | solicitud | ajustes`.

### 3.1 macOS (app nativa Tauri)

| Permiso | Detección | Solicitud | Ajustes | Notas |
|---|---|---|---|---|
| micrófono | `api` | `al-abrir` | ✅ | `AVCaptureDevice.authorizationStatus` |
| cámara | `api` | `al-abrir` | ✅ | `AVCaptureDevice.authorizationStatus` |
| pantalla | `api` | `panel` | ✅ | `CGPreflightScreenCaptureAccess` → solo Ajustes |
| accesibilidad | `no-legible` | `panel` | ✅ | TCC no deja leer; solo se sabe si antes constaba concedido |
| ubicación | `api` | `por-uso` | ✅ | `CLLocationManager.authorizationStatus` |
| bluetooth | `api` | `al-abrir` | ✅ | `CBCentralManager` estado |
| red-local | `no-legible` | `al-abrir` | ✅ | No hay API de lectura; se pide al abrir si falta |
| notificaciones | `api` | `al-abrir` | ✅ | `UNUserNotificationCenter` |
| segundo-plano | `indirecta` | `al-abrir` | ✅ | Se deduce de `LSUIElement` / `launchd`; Ajustes: «Elementos en segundo plano» |
| archivos | `indirecta` | `por-uso` | ✅ | File System Access / sandbox; selector nativo por uso |
| entrada-virtual | `no-legible` | `panel` | ✅ | Input Monitoring en TCC; no legible |
| energía | `no-legible` | `nada` | ❌ | No hay permiso de energía en macOS |

**Pista de denegado a mano (macOS):** TCC dice «denied» para micrófono, cámara, ubicación y
notificaciones; Accesibilidad, red local y disco completo no se leen: solo cuentan como negados a
mano si antes constaban concedidos o la persona vio el aviso.

### 3.2 Android (app nativa)

| Permiso | Detección | Solicitud | Ajustes | Notas |
|---|---|---|---|---|
| micrófono | `api` | `al-abrir` | ✅ | `checkSelfPermission(RECORD_AUDIO)` |
| cámara | `api` | `al-abrir` | ✅ | `checkSelfPermission(CAMERA)` |
| pantalla | `api` | `por-uso` | ❌ | `MediaProjection` pide diálogo cada vez |
| accesibilidad | `api` | `panel` | ✅ | `AccessibilityManager` → Ajustes > Accesibilidad |
| ubicación | `api` | `por-uso` | ✅ | `ACCESS_FINE_LOCATION` / `COARSE` |
| bluetooth | `api` | `al-abrir` | ✅ | `BLUETOOTH_CONNECT` / `SCAN` |
| red-local | `indirecta` | `por-uso` | ❌ | `NsdManager` / multicast; no hay permiso único |
| notificaciones | `api` | `al-abrir` | ✅ | `POST_NOTIFICATIONS` (Android 13+) |
| segundo-plano | `indirecta` | `panel` | ✅ | Servicios foreground + exención batería; Ajustes > Batería > Optimización |
| archivos | `api` | `panel` | ✅ | `MANAGE_EXTERNAL_STORAGE` (Android 11+) → solo Ajustes |
| energía | `indirecta` | `nada` | ❌ | Exención de optimización; se pide al instalar |

**Pista de denegado a mano (Android):** `checkSelfPermission` dice «denied»; sin diálogo posible
(`shouldShowRequestPermissionRationale` en falso y ya pedido) se trata como negado a mano.

### 3.3 Linux (app nativa / Flatpak / AppImage)

| Permiso | Detección | Solicitud | Ajustes | Notas |
|---|---|---|---|---|
| micrófono | `no-legible` | `por-uso` | ❌ | Portal de escritorio (`org.freedesktop.portal.Microphone`) |
| cámara | `no-legible` | `por-uso` | ❌ | Portal `Camera` |
| pantalla | `no-legible` | `por-uso` | ❌ | Portal `ScreenCast` |
| accesibilidad | `no-legible` | `por-uso` | ❌ | Portal `Accessibility` / AT-SPI |
| ubicación | `no-legible` | `por-uso` | ❌ | Portal `Geolocation` (GeoClue) |
| bluetooth | `indirecta` | `nada` | ❌ | BlueZ / D-Bus; no hay permiso de app |
| notificaciones | `no-legible` | `nada` | ❌ | `org.freedesktop.Notifications`; se muestra si hay servidor |
| segundo-plano | `indirecta` | `declaracion` | ❌ | `systemd --user` / autostart `.desktop` |
| archivos | `indirecta` | `por-uso` | ❌ | Portal `FileChooser` / `Documents` |
| entrada-virtual | `no-legible` | `por-uso` | ❌ | uinput / libinput; portal `Keyboard` / `Pointer` |

**Pista de denegado a mano (Linux):** No hay registro único: el portal de escritorio pregunta por
uso; sin portal no se puede leer y no se finge una negativa.

### 3.4 Windows (app nativa / MSIX / desempaquetada)

| Permiso | Detección | Solicitud | Ajustes | Notas |
|---|---|---|---|---|
| micrófono | `no-legible` | `por-uso` | ✅ | Windows no deja leer el interruptor; Ajustes > Privacidad > Micrófono |
| cámara | `no-legible` | `por-uso` | ✅ | Ajustes > Privacidad > Cámara |
| pantalla | `no-legible` | `nada` | ❌ | `GraphicsCapture` no pide permiso de usuario |
| accesibilidad | `no-legible` | `nada` | ❌ | UI Automation; no hay permiso de usuario |
| ubicación | `no-legible` | `por-uso` | ✅ | Ajustes > Privacidad > Ubicación |
| bluetooth | `indirecta` | `nada` | ❌ | `BluetoothLEAdvertisementWatcher`; capability en manifiesto |
| red-local | `indirecta` | `por-uso` | ❌ | `Windows.Networking.Proximity`; capability `privateNetworkClientServer` |
| notificaciones | `indirecta` | `nada` | ✅ | Toast notifications; Ajustes > Notificaciones |
| segundo-plano | `indirecta` | `al-abrir` | ✅ | `BackgroundTask` + `ExtendedExecution`; Ajustes > Apps en segundo plano |
| archivos | `indirecta` | `por-uso` | ❌ | `FileOpenPicker` / `FolderPicker` |
| entrada-virtual | `no-legible` | `nada` | ❌ | `InputInjector`; capability `inputInjectionBrokered` |

**Pista de denegado a mano (Windows):** La app no lee el interruptor de Privacidad; solo hay
negativa con constancia previa o aviso visto.

### 3.5 iOS / iPadOS (PWA / Safari / futura app Tauri)

| Permiso | Detección | Solicitud | Ajustes | Notas |
|---|---|---|---|---|
| micrófono | `api` | `al-abrir` | ✅ | `AVAudioSession.recordPermission` |
| cámara | `api` | `al-abrir` | ✅ | `AVCaptureDevice.authorizationStatus` |
| pantalla | `api` | `por-uso` | ❌ | `ReplayKit` / Broadcast Upload Extension; por uso |
| accesibilidad | `api` | `panel` | ✅ | `UIAccessibility` / Guided Access; Ajustes > Accesibilidad |
| ubicación | `api` | `por-uso` | ✅ | `CLLocationManager` |
| bluetooth | `api` | `al-abrir` | ✅ | `CBCentralManager` / `CBPeripheralManager` |
| red-local | `api` | `por-uso` | ❌ | `NSLocalNetworkUsageDescription` + Bonjour; por uso |
| notificaciones | `api` | `al-abrir` | ✅ | `UNUserNotificationCenter` |
| segundo-plano | `indirecta` | `declaracion` | ❌ | `BGAppRefreshTask` / `BackgroundModes`; se declara en `Info.plist` |
| archivos | `indirecta` | `por-uso` | ✅ | File Provider / Document Picker; Ajustes > Archivos |

**Pista de denegado a mano (iOS):** AVFoundation y CoreLocation dicen «denied»; el resto se deduce
por uso y no se marca negado por sospecha.

### 3.6 Navegador web (PWA / página)

| Permiso | Detección | Solicitud | Ajustes | Notas |
|---|---|---|---|---|
| micrófono | `api` | `al-abrir` | ✅ | `navigator.permissions.query({name:'microphone'})` |
| cámara | `api` | `al-abrir` | ✅ | `navigator.permissions.query({name:'camera'})` |
| pantalla | `api` | `por-uso` | ❌ | `getDisplayMedia` pide diálogo cada vez |
| ubicación | `api` | `por-uso` | ✅ | `navigator.permissions.query({name:'geolocation'})` |
| bluetooth | `api` | `por-uso` | ❌ | `navigator.bluetooth.requestDevice` por uso |
| notificaciones | `api` | `al-abrir` | ✅ | `Notification.permission` + `navigator.permissions.query` |
| archivos | `api` | `por-uso` | ❌ | File System Access API (`showOpenFilePicker`) por uso |
| segundo-plano | `indirecta` | `nada` | ❌ | Service Worker / Periodic Background Sync; no hay permiso único |

**Pista de denegado a mano (navegador):** La Permissions API dice «denied» para micrófono, cámara,
ubicación y notificaciones; el resto se deduce por uso.

### 3.7 Terminal (CLI / servicio / daemon)

| Permiso | Detección | Solicitud | Ajustes | Notas |
|---|---|---|---|---|
| (ninguno) | `no-aplica` | `nada` | ❌ | El terminal no pide permisos; hereda los del proceso padre |

**Pista de denegado a mano (terminal):** No es una app con diálogos: sus permisos son del sistema
(TCC, grupos, udev, polkit, firewall) y se conceden al binario o al servicio, no a StarSeed.

## 4 · Reglas de decisión (código en `src/lib/permisos/matriz.ts`)

Dado un `medio`, un `permiso` y su `estado` actual:

1. **`no-aplica` / `no-disponible`** → `nada` (no se muestra, no se pide).
2. **`concedido`** → `listo` (se muestra como concedido).
3. **`denegado-a-mano`** → `abrir-ajustes` si `ajustes=true`, si no `nada` (**nunca** vuelve a `pedir`).
4. **`por-uso`** o la celda tiene `solicitud === "por-uso"` → `por-uso` al abrir; `pedir` en el momento de uso (`momento === "uso"`).
5. **`solicitud === "panel"`** → `abrir-ajustes` si `ajustes=true`, si no `nada`.
6. **`solicitud === "nada"` o `"declaracion"`** → `nada`.
7. **Resto** (`falta`, `desconocido` con `solicitud` preguntable) → `pedir`.

**Al instalar y al abrir** se ejecuta `planDeApertura(medio, estadosConocidos, "abrir")` (o
`"instalar"`). El resultado lista cada permiso con su `estado` y `accion`. Los que salen
`pedir` se piden **uno a uno** en el orden de la matriz; los `abrir-ajustes` se muestran en una
lista aparte con botón «Abrir ajustes».

**En el uso** (`momento === "uso"`) se vuelve a evaluar solo el permiso que toca; si pasa de
`por-uso` a `pedir`, se muestra el diálogo nativo en ese gesto.

## 5 · Pruebas (ver `src/lib/permisos/__tests__/matriz.test.ts`)

- `celdaDe` devuelve `no-aplica` para permisos ajenos al medio.
- `estadoInicial` distingue `por-uso`, `desconocido` (ilegible), `falta` y `no-aplica`.
- `estadoDesdeLectura`:
  - Sin soporte → `no-disponible` (o `no-aplica` si el medio no lo pide).
  - Concedido manda sobre todo.
  - `denegado-a-mano` **solo** con `diceDenegado` o `antesConcedido`.
  - Ilegible sin evidencia → `desconocido` (nunca `denegado-a-mano` por sospecha).
  - Permisos `por-uso` → `por-uso`, no `falta`.
  - Sin lectura previa, lo preguntable → `falta`.
- `decidir`:
  - Concedido → `listo`; no-aplica → `nada`.
  - Denegado a mano → `abrir-ajustes` (si hay ajustes) / `nada`; **nunca** `pedir`.
  - Falta → `pedir` al abrir; panel → `abrir-ajustes`; Linux ilegible → `por-uso`.
  - Por-uso → `por-uso` al abrir, `pedir` en uso.
  - Declaración / nada → `nada`.
- `planDeApertura`:
  - macOS pide lo útil que falta; no pide lo `por-uso` ni lo de `panel`.
  - Si ya está `denegado-a-mano`, no se pide y sale en `aAjustes`.
  - Mismo plan al instalar y al abrir.
  - Terminal → plan vacío.

## 6 · Integración por medio (cola de tareas)

Ver `starseed_memory_root/olas/cola-permisos-por-medio-1119.json` (parte 3). Cada tarea
implementa la lectura real del estado del sistema para su medio y conecta `planDeApertura` con la
UI de Genesis (pantalla de permisos al instalar/abrir, lista con «Abrir ajustes», petición por uso).

---

> **Fin del contrato.** La implementación pura está en `src/lib/permisos/matriz.ts` con sus
> pruebas. La cola de aplicación por medio está en el archivo JSON de la ola.