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

Columnas: **Detección** = cómo sabe el medio el estado (`api`, `indirecta`, `no-legible`, `no-aplica`).
**Solicitud** = cuándo permite el medio pedirlo (`al-instalar`, `al-abrir`, `por-uso`, `panel`, `declaracion`, `nada`).
**Ajustes** = si hay pantalla de Ajustes que abrir (`sí`/`no`).
**Pista de «denegado a mano»** = frase corta que se enseña junto a la lista para que la persona
entienda por qué ese permiso aparece como negado.

### 2.1 macOS (13 Ventura – 15 Sequoia)

| Permiso | Detección | Solicitud | Ajustes | Pista de «denegado a mano» |
|---|---|---|---|---|
| Micrófono | api | al-abrir | sí | TCC dice «denied» para micrófono, cámara, ubicación y notificaciones. |
| Cámara | api | al-abrir | sí | TCC dice «denied» para micrófono, cámara, ubicación y notificaciones. |
| Pantalla | api | panel | sí | TCC dice «denied» para Grabación de pantalla; macOS 15 vuelve a pedir confirmación periódica. |
| Accesibilidad | no-legible | panel | sí | TCC no deja leerlo: solo cuenta como negado si antes constaba concedido o la persona vio el aviso. |
| Ubicación (mapa) | api | por-uso | sí | TCC dice «denied» para micrófono, cámara, ubicación y notificaciones. |
| Bluetooth | api | al-abrir | sí | `CBManager authorization` dice «denied». |
| Red local | no-legible | al-abrir | sí | macOS no deja leer este permiso: se deduce de si la malla local responde. |
| Notificaciones | api | al-abrir | sí | Plugin dice «denied» (no distingue «negado» de «sin preguntar»). |
| Segundo plano | indirecta | al-abrir | sí | Se deduce de «Abrir al iniciar sesión» + latido vivo; no hay API única. |
| Archivos | indirecta | por-uso | sí | Selector de carpetas concede la elegida; no hay API para listar. |
| Entrada virtual | no-legible | panel | sí | Monitorización de entrada no se lee; se deduce por aviso previo o constancia. |
| Energía | no-legible | nada | no | Se lee sin pedir (`IOPMAssertion`, `thermalState`); no hay permiso. |

### 2.2 Android (12 – 16)

| Permiso | Detección | Solicitud | Ajustes | Pista de «denegado a mano» |
|---|---|---|---|---|
| Micrófono | api | al-abrir | sí | `checkSelfPermission` dice «denied»; dos negativas = ya no pregunta. |
| Cámara | api | al-abrir | sí | `checkSelfPermission` dice «denied»; dos negativas = ya no pregunta. |
| Pantalla | api | por-uso | no | MediaProjection pide confirmación en CADA sesión; token vale una vez. |
| Accesibilidad | api | panel | sí | `ENABLED_ACCESSIBILITY_SERVICES` no incluye el servicio; «Permitir ajustes restringidos» puede estar gris. |
| Ubicación (mapa) | api | por-uso | sí | `checkSelfPermission` dice «denied» para `ACCESS_FINE_LOCATION`/`COARSE`. |
| Bluetooth (cercanos) | api | al-abrir | sí | `checkSelfPermission` dice «denied» para `BLUETOOTH_SCAN/CONNECT/ADVERTISE`. |
| Red local | indirecta | por-uso | no | Android 16 anuncia protección opcional; hoy no hay API para leerla. |
| Notificaciones | api | al-abrir | sí | `areNotificationsEnabled` dice false; canal puede estar bloqueado. |
| Segundo plano | indirecta | panel | sí | Servicio en primer plano declarado; exención de batería en su diálogo. |
| Archivos | api | panel | sí | `Environment.isExternalStorageManager` dice false. |
| Entrada virtual | no-legible | panel | sí | Superposición (`SYSTEM_ALERT_WINDOW`) se lee con `Settings.canDrawOverlays`. |
| Energía | indirecta | nada | no | `REQUEST_IGNORE_BATTERY_OPTIMIZATIONS` se lee; no hay permiso propio. |

### 2.3 Windows 10/11 (apps de escritorio)

| Permiso | Detección | Solicitud | Ajustes | Pista de «denegado a mano» |
|---|---|---|---|---|
| Micrófono | no-legible | por-uso | sí | La app no lee el interruptor de Privacidad; solo hay negativa con constancia previa o aviso visto. |
| Cámara | no-legible | por-uso | sí | La app no lee el interruptor de Privacidad; solo hay negativa con constancia previa o aviso visto. |
| Pantalla | no-legible | nada | no | Windows no pide permiso para capturar; marca con borde amarillo. |
| Accesibilidad | no-legible | nada | no | `SendInput` funciona salvo UIPI/UAC; `uiAccess` necesita firma e instalación en Program Files. |
| Ubicación (mapa) | no-legible | por-uso | sí | El mapa usa la ubicación del navegador; Windows 11 24H2 pide «Ubicación» para apps de escritorio. |
| Bluetooth | indirecta | nada | sí | WinRT mira «Radios»; no hay consentimiento de app. |
| Red local | indirecta | por-uso | no | Firewall pregunta la primera vez que la neurona escucha fuera de 127.0.0.1. |
| Notificaciones | indirecta | nada | sí | Activadas por defecto; se apagan en Configuración › Notificaciones. |
| Segundo plano | indirecta | al-abrir | sí | Autostart (plugin); se lee el estado. |
| Archivos | indirecta | por-uso | no | No hay selector nativo unificado; cada app usa el suyo. |
| Entrada virtual | no-legible | nada | no | No hay permiso; `SendInput` limitado por UIPI. |
| Energía | indirecta | nada | no | `powercfg`/API de esquemas; no hay permiso. |

### 2.4 Linux (X11)

| Permiso | Detección | Solicitud | Ajustes | Pista de «denegado a mano» |
|---|---|---|---|---|
| Micrófono | no-legible | por-uso | no | WebKitGTK pregunta a la app; no hay pantalla de permisos única (GNOME/KDE…). |
| Cámara | no-legible | por-uso | no | WebKitGTK pregunta a la app; no hay pantalla de permisos única. |
| Pantalla | no-legible | nada | no | En X11 cualquier cliente lee la pantalla sin aislamiento. |
| Accesibilidad | no-legible | por-uso | no | XTest (enigo) funciona sin permiso; Wayland usa portal RemoteDesktop. |
| Ubicación | no-legible | por-uso | no | No hay API unificada; depende del escritorio. |
| Bluetooth | indirecta | nada | no | BlueZ por D-Bus; polkit solo para emparejar. |
| Red local | no-legible | nada | no | Linux no pide permiso para red local. |
| Notificaciones | no-legible | nada | no | No hay permiso; `libnotify` funciona si el daemon corre. |
| Segundo plano | indirecta | declaracion | no | `.desktop` en `~/.config/autostart`; portal Background en Flatpak. |
| Archivos | indirecta | por-uso | no | Portal `org.freedesktop.portal.FileChooser` en Flatpak; X11 sin aislamiento. |
| Entrada virtual | no-legible | por-uso | no | XTest funciona; Wayland necesita portal RemoteDesktop (libei experimental). |
| Energía | no-legible | nada | no | `/sys/class/backlight`, `PowerManager`, `NetworkManager`; no hay permiso. |

### 2.5 Linux (Wayland)

| Permiso | Detección | Solicitud | Ajustes | Pista de «denegado a mano» |
|---|---|---|---|---|
| Micrófono | no-legible | por-uso | no | Portal Camera en Flatpak; cada escritorio pone su ajustes y la app no sabe cuál. |
| Cámara | no-legible | por-uso | no | Portal Camera en Flatpak; cada escritorio pone su ajustes y la app no sabe cuál. |
| Pantalla | api | por-uso | no | Portal `org.freedesktop.portal.ScreenCast` con selector en cada sesión. |
| Accesibilidad | api | por-uso | no | Portal `RemoteDesktop` pregunta en cada sesión. |
| Ubicación | no-legible | por-uso | no | No hay API unificada; depende del escritorio. |
| Bluetooth | indirecta | nada | no | BlueZ por D-Bus; igual que X11. |
| Red local | no-legible | nada | no | Linux no pide permiso para red local. |
| Notificaciones | no-legible | nada | no | No hay permiso; `libnotify` funciona si el daemon corre. |
| Segundo plano | indirecta | declaracion | no | `.desktop` en `~/.config/autostart`; portal Background en Flatpak. |
| Archivos | indirecta | por-uso | no | Portal `FileChooser` en Flatpak. |
| Entrada virtual | api | por-uso | no | Portal `RemoteDesktop` pregunta en cada sesión. |
| Energía | no-legible | nada | no | `org.freedesktop.appearance`, `logind`; no hay permiso. |

### 2.6 iOS / iPadOS (PWA / navegador)

| Permiso | Detección | Solicitud | Ajustes | Pista de «denegado a mano» |
|---|---|---|---|---|
| Micrófono | api | al-abrir | sí | AVFoundation dice «denied»; se cambia en Ajustes › Privacidad y seguridad › Micrófono. |
| Cámara | api | al-abrir | sí | AVFoundation dice «denied»; se cambia en Ajustes › Privacidad y seguridad › Cámara. |
| Pantalla | api | por-uso | no | `ReplayKit` / `getDisplayMedia` pregunta cada vez; no hay concesión previa. |
| Accesibilidad | no-legible | panel | sí | No hay API para apps de terceros; solo servicios del sistema. |
| Ubicación (mapa) | api | por-uso | sí | CoreLocation dice «denied»; se cambia en Ajustes › Privacidad y seguridad › Localización. |
| Bluetooth | api | al-abrir | sí | `CBCentralManager` autorización; se cambia en Ajustes › Bluetooth. |
| Red local | api | por-uso | sí | `NSLocalNetworkUsageDescription`; iOS 14+ pide al primer uso multicast. |
| Notificaciones | api | al-abrir | sí | `UNUserNotificationCenter` autorización; se cambia en Ajustes › Notificaciones. |
| Segundo plano | indirecta | declaracion | no | `UIBackgroundModes` en `Info.plist`; iOS gestiona la ejecución. |
| Archivos | indirecta | por-uso | sí | File System Access no existe; selector nativo `UIDocumentPicker`. |
| Entrada virtual | no-legible | nada | no | No existe para apps de terceros. |
| Energía | indirecta | nada | no | `UIDevice.batteryState`, `ProcessInfo.thermalState`; no hay permiso. |

### 2.7 Navegador web (Chrome/Edge/Firefox/Safari — PWA o página)

| Permiso | Detección | Solicitud | Ajustes | Pista de «denegado a mano» |
|---|---|---|---|---|
| Micrófono | api | al-abrir | sí | Permissions API dice «denied»; el icono del candado lo muestra. |
| Cámara | api | al-abrir | sí | Permissions API dice «denied»; el icono del candado lo muestra. |
| Pantalla | api | por-uso | no | `getDisplayMedia` pregunta cada vez; no hay concesión persistente. |
| Ubicación | api | por-uso | sí | Permissions API dice «denied» para `geolocation`. |
| Bluetooth | api | por-uso | no | `navigator.bluetooth.requestDevice` pregunta cada vez; no hay estado previo. |
| Red local | no-aplica | nada | no | No hay API de red local en la web estándar. |
| Notificaciones | api | al-abrir | sí | Permissions API dice «denied» para `notifications`; `Notification.permission`. |
| Segundo plano | indirecta | nada | no | Service Worker + Push API; no hay permiso único de «segundo plano». |
| Archivos | api | por-uso | no | File System Access API (`showDirectoryPicker`); solo Chrome/Edge. |
| Entrada virtual | no-aplica | nada | no | No existe en la web. |
| Energía | no-aplica | nada | no | Battery Status API deprecada/limitada; no hay permiso. |

### 2.8 Terminal (CLI / servicio / SSH)

| Permiso | Detección | Solicitud | Ajustes | Pista de «denegado a mano» |
|---|---|---|---|---|
| (todos) | no-aplica | nada | no | No es una app con diálogos: sus permisos son del sistema (TCC, grupos, udev, polkit, firewall) y se conceden al binario o al servicio, no a StarSeed. |

## 3 · Reglas de la tarea (lo que implementa la parte 2)

1. **Al instalar y al abrir:** se ejecuta `planDeApertura(medio, estadosGuardados)` que devuelve, para
   cada permiso del medio, su estado y la acción (`pedir`, `abrir-ajustes`, `por-uso`, `listo`, `nada`).
2. **Lo que falta y el medio permite preguntar** (`accion === "pedir"`): se pide **una vez** con su
   porqué en palabras claras. Si la persona concede, sigue; si deniega, pasa a `denegado-a-mano`.
3. **Lo denegado a mano** (`estado === "denegado-a-mano"`): **nunca** se vuelve a pedir solo. Se
   muestra en la lista con su título, el texto «Denegado: se cambia en Ajustes» y, si `ajustes === true`,
   un botón «Abrir ajustes» que abre la pantalla exacta del sistema (`permisos_sistema_abrir`).
4. **Lo por uso** (`solicitud === "por-uso"`): no se pide al abrir; se pide **en el gesto** de la
   persona (botón «Usar mi ubicación», «Compartir pantalla», «Iniciar llamada»…).
5. **Lo que el sistema no deja leer** (`deteccion === "no-legible"`): se trata como `desconocido`
   (no `denegado-a-mano`); si no hay constancia de negativa, se puede pedir **una vez** al abrir
   (si `solicitud !== "por-uso"` y `solicitud !== "panel"`).
6. **Nada se concede por la persona.** Abrir Ajustes deja el interruptor en sus manos.

## 4 · Funciones puras expuestas (parte 2: `src/lib/permisos/matriz.ts`)

| Función | Qué hace |
|---|---|
| `celdaDe(medio, permiso)` | Devuelve `{ deteccion, solicitud, ajustes }` para ese permiso en ese medio. |
| `permisosDe(medio)` | Lista de permisos que ese medio contempla (en orden). |
| `mediosDe(permiso)` | Medios que contemplan ese permiso. |
| `estadoInicial(celda)` | Estado antes de leer nada del sistema (`falta`, `por-uso`, `desconocido`, `no-aplica`, `no-disponible`). |
| `estadoDesdeLectura(medio, permiso, lectura)` | Clasifica la lectura del sistema a `concedido`, `falta`, `denegado-a-mano`, `por-uso`, `desconocido`, `no-disponible`, `no-aplica`. **Regla de oro:** `desconocido` nunca se convierte en `denegado-a-mano` por sospecha. |
| `decidir(celda, estado, momento)` | Acción a tomar: `pedir`, `abrir-ajustes`, `por-uso`, `listo`, `nada`. Lo denegado a mano jamás vuelve a `pedir`. |
| `planDeApertura(medio, estados, momento)` | Plan completo al instalar/abrir: array de `{ permiso, estado, accion }`. |
| `aPedir(filas)` | Permisos con `accion === "pedir"` (los que toca pedir ahora). |
| `aAjustes(filas)` | Permisos con `accion === "abrir-ajustes"` (los que se muestran con botón). |

## 5 · Cola por medio (parte 3: `starseed_memory_root/olas/cola-permisos-por-medio-1119.json`)

Cada tarea aplica la matriz a un medio concreto: cablea la lectura real del sistema
(`permisos_sistema_estado` en nativo, `consultarPermiso` en web), muestra la lista con
`planDeApertura` y ejecuta `aPedir`/`aAjustes` con los botones correctos.
