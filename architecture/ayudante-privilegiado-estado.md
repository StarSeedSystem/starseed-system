# Estado del Ayudante Privilegiado (TRM1128B)

> **Decisión de Maggasukha (28-11-2026):** SÍ a reactivar el ayudante privilegiado de la
> terminal entre neuronas «cuando esté completo y revisado». El visto bueno **ya está dado**.
> Lo que falta es la **revisión de la dirección** y la **conexión final al instalador**
> (`tauri.conf.json`, `lib.rs`, `build.rs` y `capabilities/`). Esa conexión NO la hace esta
> tarea: la hace la dirección después de revisar este documento.
>
> Contrato de órdenes: `architecture/terminal-entre-neuronas.md` (TRM1125).
> Permisos y concesión «acceso al equipo»: `architecture/permisos-y-control-del-dispositivo.md` §4.8.

## 1. Alcance y división de la tarea

TRM1128B se dividió en dos partes para que cada una pase sus puertas por separado:

| Parte | Qué toca | Estado |
|---|---|---|
| **d1 (esta)** | `architecture/ayudante-privilegiado-estado.md`, `native/src-tauri/linux/postinst`, `native/src-tauri/linux/prerm` | Hecha: guiones Linux completos y documento de revisión. |
| d2 | `windows/hooks.nsh`, `src/ayudante_windows_logica.rs`, pruebas `scripts/puente/test_ayudante_privilegiado.py`, estado real de macOS | Fuera de esta parte: no se adelanta. |

Regla de la ola: **una tarea, ≤3 archivos**. Por eso esta parte no toca la fuente del
ayudante Linux (`deploy/ayudante/linux/starseed-ayudante`), ni `tauri.conf.json`, ni
`lib.rs`, ni `build.rs`, ni `capabilities/`. Todo lo que la dirección debe conectar está
en §5, con el diff exacto.

## 2. Qué existe hoy (fuentes reales)

| Pieza | Ruta | Estado |
|---|---|---|
| Ayudante Linux (bash, órdenes tipadas) | `deploy/ayudante/linux/starseed-ayudante` | Existe y se empaqueta como recurso. |
| Instalador Linux (manual) | `deploy/ayudante/linux/instalar.sh` | Existe (instalación a mano). |
| `postinst` del paquete | `native/src-tauri/linux/postinst` | **Completado en esta tarea.** |
| `prerm` del paquete | `native/src-tauri/linux/prerm` | **Completado en esta tarea.** |
| Ayudante macOS (SMAppService) | `native/src-tauri/src/ayudante_macos.rs` + `_logica.rs` | Registrado en `lib.rs` solo en macOS. |
| Ayudante Windows (servicio + UAC) | `native/src-tauri/src/ayudante_windows.rs` + `_logica.rs` | Lógica pura con pruebas; **sin compilar ni registrar** (DIR1128A lo retiró a medias). |
| Hooks NSIS Windows | `native/src-tauri/windows/hooks.nsh` | Existe; instala/desinstala el servicio. |
| Capability | `native/src-tauri/capabilities/acceso-equipo.json` | Ya concede `allow-ayudante-*` de macOS. |

**Dónde está la fuente Linux:** `grep -rl starseed-ayudante native/` solo devuelve
`postinst`, `prerm` y los módulos macOS/Windows. La fuente real del ayudante Linux vive en
`deploy/ayudante/linux/starseed-ayudante` (bash) y el paquete la coloca en
`/usr/lib/starseed-os/resources/starseed-ayudante`. El `postinst` la copia a
`/usr/local/sbin/starseed-ayudante` con dueño `root:root` y modo `0755`.

## 3. Órdenes tipadas: lista cerrada

El contrato es **uno solo** para los tres sistemas; cada ayudante acepta únicamente su
vocabulario y rechaza lo demás. No hay shell libre en las órdenes normales.

### Linux (`deploy/ayudante/linux/starseed-ayudante`)

`main()` despacha con un `case` cerrado:

```
almacenes     estado | salud | formatear --serie X | montar | desmontar | verificar
servicios     lista | estado N | iniciar N | parar N | reiniciar N
actualizar    estado | buscar | aplicar
registros     leer [--lineas N] [--servicio N]
reiniciar     app
modo-completo activar --caducidad-min N | desactivar | estado
estado        (sin suborden)
```

- Cada `cmd_*` vuelve a usar `case` para su suborden; una suborden desconocida sale con 1.
- Una orden de primer nivel desconocida también sale con 1 (no hay «passthrough»).
- `modo-completo` **no** ejecuta shell: solo escribe `{activo, expira}` en
  `/run/starseed-ayudante/modo-completo.json` con caducidad 1–1440 min. El modo completo
  con shell root **no está implementado en Linux** (ver §4, punto «sin shell»).

### macOS (`ayudante_macos_logica.rs`)

`enum OrdenAyudante` con `#[serde(rename_all = "snake_case")]`:

```
almacenes_estado, almacen_salud, almacen_formatear, almacen_montar, almacen_desmontar,
almacen_verificar, servicios_estado, servicio_iniciar, servicio_parar, servicio_reiniciar,
actualizar_app, logs_leer, reiniciar_app, terminal_administrador
```

`serde` rechaza cualquier variante desconocida antes de entrar en `decidir_orden`. Las
órdenes de servicio solo aceptan `com.starseed.*`; formatear solo series autorizadas.

### Windows (`ayudante_windows_logica.rs`)

Mismo `enum OrdenAyudante` que macOS (nombres snake_case). Además de las guardas de macOS,
`identificador_seguro()` exige que serie y servicio solo lleven letras, cifras y `_ - .`
(máx. 64), de modo que no se cuele `;`, `|`, comillas ni espacios en un argumento de
PowerShell.

> **Estado Windows:** la lógica pura y sus pruebas están escritas, pero el módulo **no se
> declara en `lib.rs`** ni se compila (lo retiró DIR1128A). La conexión es de la dirección
> (§5); no se inventa un `ayudante.exe` a medias.

## 4. Seguridad, punto por punto (evidencia)

Leyenda: **✅** demostrado en el árbol · **⚠️** existe pero le falta un cierre · **❌** pendiente.

| # | Requisito | Evidencia principal | Estado |
|---|---|---|---|
| 1 | Lista cerrada de órdenes | `case` de `main()` y de cada `cmd_*`; `enum OrdenAyudante` con serde | ✅ |
| 2 | Sin shell ni interpolación de cadenas | `Command::new(...)` con argumentos; `case` bash; `identificador_seguro` | ⚠️ (excepción auditada `terminal_administrador` y huecos Linux) |
| 3 | Autenticación de quien llama | sudoers + grupo `starseed`; `EUID`; ventana `main` + origen en Rust | ⚠️ (falta `SUDO_UID` vs. usuario de sesión; Windows sin ACL) |
| 4 | «Acceso al equipo» con nivel administrador, comprobado en nativo | `acceso_equipo::exigir` en `terminal_remota.rs`; `Concesion::concedida` privada | ⚠️ (el nivel no se guarda; `ayudante_*` no llama a `exigir`) |
| 5 | Registro de cada orden | `log_orden` (Linux), `anotar_registro` (macOS/Windows), cadena SHA-256 | ⚠️ (Linux sin sudo cae a `/tmp`) |
| 6 | Desinstalación limpia | `prerm`; `launchctl bootout`; `un.onUninstSuccess` + `sc delete` | ✅ / ⚠️ (Windows: borrado del `.exe` depende del NSIS) |

### 4.1 Lista cerrada de órdenes — ✅

- Linux: `main()` solo reconoce `almacenes`, `servicios`, `actualizar`, `registros`,
  `reiniciar`, `modo-completo`, `estado`, `--help`/`-h`/`ayuda` y vacío. Cualquier otra
  cosa imprime «Orden desconocida» y sale con 1. Cada `cmd_*` repite el patrón para su
  suborden (`*) echo "Suborden desconocida"; exit 1`).
- macOS y Windows: el `enum OrdenAyudante` es la lista completa; `serde` falla con una
  variante que no exista y `decidir_orden` no tiene rama comodín que ejecute nada.
- Prueba de que no se cuela una orden nueva sin tocar el contrato: el `match` de
  `ayudante_macos.rs`/`ayudante_windows.rs` es exhaustivo sobre el `enum`.

### 4.2 Sin shell ni interpolación de cadenas — ⚠️

Lo que sí está demostrado:

- macOS: todas las órdenes usan `Command::new("diskutil" | "launchctl" | "log" | "open")`
  con `.args([...])`; no hay `sh -c` salvo en `terminal_administrador`, que es la excepción
  auditada del contrato.
- Windows: `identificador_seguro()` (letras, cifras, `_ - .`, máx. 64) frena `;`, `|`,
  comillas, `$()` y espacios en serie/servicio; la lógica pura se prueba con
  `identificador_seguro_rechaza_inyeccion` y `servicio_con_inyeccion_se_rechaza`.
- Linux: el despacho es `case`, no `eval`, y no hay `sh -c`; `formatear` exige que la serie
  esté en la lista autorizada (`grep -qx`) antes de tocar `mkfs`.

Huecos que la dirección debe cerrar (fuera de los 3 archivos de esta parte):

1. **Linux `servicios iniciar|parar|reiniciar`** llama `systemctl "${sub}" "${nombre}"` con
   `sub` = `iniciar/parar/reiniciar` (verbos que `systemctl` no entiende: son
   `start/stop/restart`) y **no** comprueba que `nombre` empiece por `starseed-`. Debe
   mapear el verbo y validar el prefijo, como ya hace macOS con `com.starseed.*`.
2. **Linux `modo-completo`** no ejecuta shell: solo escribe un estado con caducidad. El
   «modo completo (terminal root sin límites)» del contrato **no está implementado en
   Linux**; si se quiere, debe ser una orden explícita, con confirmación nativa y registro,
   nunca un `eval`.
3. **macOS/Windows `terminal_administrador`** es shell libre por diseño (`sh -c` /
   PowerShell). El contrato lo permite como excepción auditada, pero debe exigir
   confirmación nativa **y** nivel administrador concedido en el aparato (§4.4).

### 4.3 Autenticación de quien llama — ⚠️

- **Linux (postinst de esta tarea):** la regla de sudoers es
  `%starseed ALL=(root) NOPASSWD: /usr/local/sbin/starseed-ayudante`. Solo ese binario,
  sin argumentos declarados (sin comodines) y nunca root general. El ayudante exige
  `EUID == 0` para las órdenes que mutan (`requiere_root`), de modo que una llamada sin
  `sudo` no puede formatear, montar, parar servicios ni aplicar actualizaciones.
- **macOS:** los comandos Tauri comprueban `nativa::es_starseed_os(&app)`,
  `webview.label() == "main"` y `origen_permitido(&origen_de(&webview))`. El registro del
  LaunchDaemon lo autoriza el sistema con el diálogo de administrador
  (`launchctl bootstrap system`).
- **Windows:** los comandos Tauri comprueban lo mismo y la instalación del servicio pasa
  por UAC (`installMode: perMachine`).

**Hueco de autenticación Linux:** el ayudante comprueba que corre como root, pero **no**
comprueba que `SUDO_UID` sea el usuario de la sesión de StarSeed OS. La dirección debe
cerrarlo en `deploy/ayudante/linux/starseed-ayudante` (fuera de esta parte). La forma
mínima, una vez que la app escriba un marcador de sesión legible solo por root:

```sh
PERSONA_SESION="$(cat /run/starseed/sesion-usuario 2>/dev/null || true)"
if [ -n "${PERSONA_SESION}" ] && [ "${SUDO_USER:-}" != "${PERSONA_SESION}" ]; then
    echo "ERROR: esta orden no viene del usuario de la sesión de StarSeed OS" >&2
    log_orden "${1:-?}" "{}" "llamante_no_autorizado" 1
    exit 1
fi
```

Mientras ese marcador no exista, la frontera real es el grupo `starseed` (solo entra quien
el administrador añadió) y el propio binario `root:root 0755`.

**Hueco de autenticación Windows:** el servicio todavía no expone un canal con nombre con
ACL solo para el usuario. El `.exe` es un stub; la lógica real corre desde la app Tauri. La
dirección debe crear el binario propio (`[[bin]]` en Cargo), un named pipe con ACL
`usuario actual` + `SYSTEM` y rechazar cualquier otro cliente antes de leer una orden.

### 4.4 «Acceso al equipo» con nivel administrador, comprobado en nativo — ⚠️

Lo que sí está demostrado:

- La concesión vive en Rust, no en el almacenamiento web: `acceso_equipo.rs` la guarda en
  la carpeta de configuración de la app y solo la escribe el «sí» de un diálogo nativo.
  `Concesion::concedida` es privada y una prueba comprueba que el pegamento no tiene otro
  camino (`acceso_equipo_logica.rs`, prueba «Concesion::concedida es privada»).
- `terminal_remota.rs` llama a `acceso_equipo::exigir(&app, &webview, "terminal_remota")`
  **antes** de decidir y ejecutar; sin concesión devuelve `acceso:sin-concesion`.
- La web no ejecuta nada: `src/lib/nativa/terminal-cliente.ts` solo valida a la vista y
  pide `terminal_ejecutar`; Rust vuelve a decidir (`decidir_orden`).
- La capability `capabilities/acceso-equipo.json` es la única que concede
  `allow-ayudante-*`, `allow-terminal-ejecutar` y `allow-run-terminal`, y solo a la ventana
  `main` de los orígenes de StarSeed OS y su servidor local.

Huecos que la dirección debe cerrar:

1. **El nivel no se guarda.** La concesión es un solo interruptor; la web manda
   `nivel: "administrador"` y Rust solo valida que la cadena sea válida. Cualquier web
   comprometida podría pedir nivel administrador sin que la persona lo haya concedido. Hay
   que guardar el nivel en la concesión nativa y exigir `Administrador` para las órdenes
   admin y para el ayudante.
2. **`ayudante_ejecutar` (macOS y Windows) no llama a `acceso_equipo::exigir`.** Solo
   comprueba origen/ventana. Hay que añadir la misma exigencia que `terminal_remota.rs`
   antes de ejecutar cualquier orden del ayudante.
3. **En Linux el nivel administrador no pasa por el ayudante.** `terminal_remota.rs`
   ejecuta todas las órdenes con `sh -c` en el proceso de la app; para nivel administrador
   debería invocar `/usr/local/sbin/starseed-ayudante` con la orden tipada y sus argumentos,
   no abrir un shell. Así el nivel administrador queda de verdad en manos del binario
   `root:root` y de su lista cerrada.

### 4.5 Registro de cada orden — ⚠️

- **Linux:** `log_orden()` escribe JSON Lines en
  `/var/log/starseed-ayudante/ordenes.log` con `timestamp`, `orden`, `args`, `resultado`,
  `codigo` y un `hash` SHA-256 que encadena con la línea anterior. El `postinst` crea el
  directorio `root:adm 0750`. Cada `cmd_*` llama a `log_orden` en el camino de éxito y en
  los rechazos (`fallo_sin_root`, `serie_no_autorizada`, `anti_repeticion`, etc.).
- **macOS:** `anotar_registro()` usa `acceso_equipo_logica::linea_registro` con el hash
  anterior y escribe en `~/Library/Logs/app.starseed.os/ayudante.log` (y una línea corta
  en `enlaces.log`). Anota `registro-pedido`, `registrado`, `rechazada`, `a-confirmar`,
  `ejecutada`, `terminada`, `desregistrado`.
- **Windows:** el mismo patrón en `%LOCALAPPDATA%\StarSeed OS\Logs\ayudante.log`, con los
  eventos `instalacion-pedida`, `instalado`, `rechazada`, `ejecutada`, `terminada`,
  `desinstalado`.

**Hueco Linux:** si una orden de solo lectura (`almacenes estado`, `servicios lista`,
`estado`) se ejecuta **sin** `sudo`, el ayudante no puede escribir en `/var/log` y cae a
`/tmp/starseed-ayudante/ordenes.log`. El registro en `/var/log` solo queda garantizado para
las órdenes que pasan por `sudo`. Para cerrarlo: invocar siempre el ayudante con `sudo -n`
desde la app, o dar al grupo `starseed` escritura acotada en el directorio de registro
(con el riesgo de manipulación que eso trae). La primera opción es la recomendada.

### 4.6 Desinstalación limpia — ✅ / ⚠️

- **Linux (esta tarea):** `native/src-tauri/linux/prerm` elimina
  `/etc/sudoers.d/starseed-ayudante` y su `.tmp` si quedó a medias, elimina
  `/usr/local/sbin/starseed-ayudante` y borra `/run/starseed-ayudante` solo si está vacío.
  Conserva `/etc/starseed` y `/var/log/starseed-ayudante` (datos de la persona) y no borra
  el grupo `starseed` (puede tener otros usos). Es idempotente y termina con 0.
- **macOS:** `ayudante_desregistrar` ejecuta `launchctl bootout system com.starseed.ayudante`
  y deja el estado en `registrado: false`. Al quitar la app, el bundle se va con ella. El
  plist temporal de `registrar_ayudante_nativo` queda en el directorio temporal del sistema;
  es inocuo, pero puede limpiarse en el desregistro.
- **Windows:** `windows/hooks.nsh` engancha `un.onUninstSuccess` →
  `StarSeed_UninstallService`, que comprueba si existe el servicio, lo para
  (`sc.exe stop`), espera y lo borra (`sc.exe delete`). `StarSeed_InstallService` ya
  comprueba `IfFileExists "${STARSEED_AYUDANTE_EXE}"` antes de crear el servicio.
  **Hueco:** si falta el `.exe`, hoy muestra un `MessageBox` en vez de omitir el servicio en
  silencio; y el borrado de `ayudante.exe` al desinstalar depende de que el NSIS lo haya
  instalado con `File`/`Delete` (hoy no está en el árbol). Es parte de d2.

## 5. Cambios de conexión (diff exacto para la dirección)

Esta sección es lo que la dirección aplica **después** de revisar. No se aplica en d1.
Todos los archivos referenciados en el diff inmediato existen ya en el repositorio; los
binarios que aún no existen van aparte, marcados **pendiente**, para no romper
`tauri-conf-empaquetado.test.ts` ni `tauri build`.

### 5.1 `native/src-tauri/tauri.conf.json`

```diff
--- a/native/src-tauri/tauri.conf.json
+++ b/native/src-tauri/tauri.conf.json
@@
     "windows": {
       "nsis": {
-        "installMode": "perMachine"
+        "installMode": "perMachine",
+        "installerHooks": "windows/hooks.nsh"
       }
     },
     "linux": {
       "deb": {
-        "depends": ["gstreamer1.0-nice", "gstreamer1.0-plugins-bad"]
+        "depends": ["gstreamer1.0-nice", "gstreamer1.0-plugins-bad", "jq"],
+        "files": {
+          "../deploy/ayudante/linux/starseed-ayudante": "/usr/lib/starseed-os/resources/starseed-ayudante"
+        },
+        "postInstallScript": "linux/postinst",
+        "preRemoveScript": "linux/prerm"
+      },
+      "rpm": {
+        "files": {
+          "../deploy/ayudante/linux/starseed-ayudante": "/usr/lib/starseed-os/resources/starseed-ayudante"
+        },
+        "postInstallScript": "linux/postinst",
+        "preRemoveScript": "linux/prerm"
       }
     }
```

Por qué así:

- `postInstallScript` y `preRemoveScript` van en **camelCase** (Tauri 2 los rechaza con
  guiones; ya costó la .69).
- `jq` entra en `depends` porque el ayudante lo usa para todas sus respuestas JSON.
- `files` coloca el ayudante exactamente en `/usr/lib/starseed-os/resources/`, que es la
  ruta que `postinst` lee (`AYUDANTE_ORIGEN`). No se usa `bundle.resources` para Linux
  porque su destino por defecto no es esa ruta.
- `installerHooks` (no `include`) es la clave de Tauri 2 para el `.nsh` de NSIS.

**Pendiente (no aplicar hasta que exista el binario):** cuando d2 cree el ejecutable de
Windows, añadir en `bundle.resources`:

```diff
     "resources": {
+      "../deploy/ayudante/windows/ayudante.exe": "ayudante.exe"
+    },
```

y, cuando exista el ayudante macOS firmado, en `bundle.macOS.files`:

```diff
     "macOS": {
+      "files": {
+        "../deploy/ayudante/macos/ayudante": "Contents/Library/LaunchServices/ayudante"
+      },
       "minimumSystemVersion": "10.15",
```

### 5.2 `native/src-tauri/build.rs`

`COMANDOS_APP` debe contener **todos** los comandos registrados en `lib.rs` (la prueba
`contrato-rust.test.ts` compara las dos listas). Añadir los de Windows cuando se registren:

```diff
     "ayudante_registrar",
     "ayudante_desregistrar",
     "ayudante_estado",
     "ayudante_ejecutar",
+    // TRM1128B · Windows (servicio con UAC)
+    "ayudante_instalar",
+    "ayudante_desinstalar",
```

No añadir nada de Linux: si el ayudante Linux se invoca desde Rust con un módulo propio,
sus comandos son `ayudante_estado` y `ayudante_ejecutar`, que ya están. Si se añade un
`ayudante_linux.rs` con nombres nuevos, hay que añadirlos aquí y en `lib.rs` a la vez.

### 5.3 `native/src-tauri/capabilities/acceso-equipo.json`

```diff
--- a/native/src-tauri/capabilities/acceso-equipo.json
+++ b/native/src-tauri/capabilities/acceso-equipo.json
@@
     "allow-ayudante-registrar",
     "allow-ayudante-desregistrar",
     "allow-ayudante-estado",
     "allow-ayudante-ejecutar",
+    "allow-ayudante-instalar",
+    "allow-ayudante-desinstalar",
```

Se añaden a la capability existente (misma ventana `main`, mismos orígenes) para no crear
una segunda frontera. Si se prefiere una capability propia `ayudante.json`, debe llevar el
mismo `remote.urls` que `acceso-equipo.json`, `windows: ["main"]`, `local: false` y
añadirse a `app.security.capabilities`; la prueba de contrato exige que cada comando de
escritorio tenga su `allow-<comando>` en alguna capability de escritorio.

### 5.4 `native/src-tauri/src/lib.rs`

```diff
 // (TRM1125C) Ayudante privilegiado macOS: registro SMAppService y órdenes tipadas.
 #[cfg(target_os = "macos")]
 mod ayudante_macos;
 #[cfg(any(target_os = "macos", test))]
 mod ayudante_macos_logica;
+// TRM1128B · Linux: el ayudante es un guion root:root invocado por sudoers.
+#[cfg(target_os = "linux")]
+mod ayudante_linux;
+// TRM1128B · Windows: servicio con UAC. La lógica pura ya existe.
+#[cfg(target_os = "windows")]
+mod ayudante_windows;
+#[cfg(any(target_os = "windows", test))]
+mod ayudante_windows_logica;
```

```diff
         #[cfg(target_os = "macos")]
         ayudante_macos::ayudante_ejecutar, // TRM1125C (ejecutar orden tipada)
+        #[cfg(target_os = "linux")]
+        ayudante_linux::ayudante_estado, // TRM1128B
+        #[cfg(target_os = "linux")]
+        ayudante_linux::ayudante_ejecutar, // TRM1128B
+        #[cfg(target_os = "windows")]
+        ayudante_windows::ayudante_instalar, // TRM1128B
+        #[cfg(target_os = "windows")]
+        ayudante_windows::ayudante_desinstalar, // TRM1128B
+        #[cfg(target_os = "windows")]
+        ayudante_windows::ayudante_estado, // TRM1128B
+        #[cfg(target_os = "windows")]
+        ayudante_windows::ayudante_ejecutar, // TRM1128B
```

**Antes de declarar `ayudante_windows`:** su fuente usa `ael::ultimo_hash` y
`ael::linea_registro` sin el `use crate::acceso_equipo_logica as ael;`. Hay que añadir ese
`use` (o cambiar las llamadas a `crate::acceso_equipo_logica::...`) para que compile. No se
hace en d1 porque el módulo está fuera de los 3 archivos y DIR1128A lo dejó retirado a
propósito.

### 5.5 Recursos y binarios pendientes (d2)

**Linux (listo):** no falta binario propio. El ayudante es el guion
`deploy/ayudante/linux/starseed-ayudante`; el diff de §5.1 lo coloca en
`/usr/lib/starseed-os/resources/starseed-ayudante` y el `postinst` lo copia a
`/usr/local/sbin/starseed-ayudante` con `root:root 0755`.

**Windows (pendiente, no inventar a medias):**

1. `native/src-tauri/ayudante-windows/Cargo.toml` con un binario propio:
   `[[bin]] name = "ayudante" path = "src/main.rs"`, dependencias `windows-service`,
   `windows`, `tokio`, `serde`, `serde_json`. Compilar para `x86_64-pc-windows-msvc` y
   firmar.
2. `src/main.rs` con el `service_dispatcher` y un **named pipe**
   `\\.\pipe\starseed-ayudante`. La ACL debe ser solo `SYSTEM` + el SID del usuario actual
   (nada de `Everyone`, nada de `Anonymous`), y el servicio debe rechazar clientes remotos
   (`PIPE_REJECT_REMOTE_CLIENTS`) y comprobar el PID del cliente.
3. Leer del pipe una orden tipada (el mismo `enum OrdenAyudante` + `args`), validarla con
   `ayudante_windows_logica::decidir_orden` y `identificador_seguro`, ejecutar y registrar.
4. `ayudante_windows.rs` debe hablar con el pipe en vez de lanzar `powershell` desde la app.
5. Solo entonces añadir `"../deploy/ayudante/windows/ayudante.exe": "ayudante.exe"` a
   `bundle.resources` y `ayudante_instalar`/`ayudante_desinstalar` a `build.rs` y `lib.rs`.

**macOS (estado actual):**

1. ✅ `formato_plist()` sustituye `{EXECUTABLE_PATH}` por la ruta real del ayudante.
   `ayudante_macos.rs:280-304` genera el plist con la ruta real pasada por argumento
   (`Contents/Library/LaunchServices/starseed-ayudante`), validada en `ruta_ejecutable_ayudante()`
   (línea 268-277). Prueba pura: `ayudante_macos.rs:683-691` (`formato_plist_contiene_ruta_real`).

2. ⚠️ Falta el binario firmado/notarizado en `Contents/Library/LaunchServices/starseed-ayudante`.
   El crate `ayudante-macos` existe en `native/src-tauri/ayudante-macos/` con binario `ayudante`
   y se compila en CI macOS (`.github/workflows/ci.yml:319-320` añade `cargo check` del crate).
   Firma/notarización pendiente Developer ID (mejora futura documentada en §5.5).

3. ✅ `ayudante_ejecutar` exige «acceso al equipo» con nivel administrador vía
   `acceso_equipo::exigir` (líneas 347-351). `ayudante_registrar` también lo exige
   (líneas 115-118). Ambos validan ventana `main` y origen permitido antes.

4. ✅ Plist temporal se borra tras registrar (línea 238) y al desregistrar (líneas 261-262).
   `desregistrar_ayudante_nativo` ejecuta `launchctl bootout` y borra socket
   (`/var/run/starseed-ayudante.sock`) y binario copiado (`/usr/local/bin/starseed-ayudante`).

5. ✅ Registro sin Developer ID: usa LaunchDaemon nativo (`launchctl bootstrap system`)
   con diálogo de administrador del sistema (la persona escribe su contraseña; la app nunca la ve).
   Documentado en `ayudante_macos.rs` (líneas 1-8) como camino actual; Developer ID como mejora futura.

### 5.6 Endurecimiento del ayudante Linux (fuera de d1)

La fuente `deploy/ayudante/linux/starseed-ayudante` no está en los 3 archivos de esta
parte. Para que el punto 3 y el punto 5 de §4 queden cerrados, la dirección (o d2) debe:

1. Comprobar `SUDO_USER` contra el usuario de la sesión de StarSeed OS (§4.3).
2. Mapear `iniciar|parar|reiniciar` a `start|stop|restart` y exigir que el servicio
   empiece por `starseed-` antes de llamar a `systemctl`.
3. Registrar también las órdenes de solo lectura en `/var/log/starseed-ayudante` (hoy, sin
   `sudo`, caen a `/tmp`), preferiblemente invocando siempre el ayudante con `sudo -n`.
4. Sustituir `lsblk ... | grep "${serie}"` por una comparación exacta de campo (el `grep`
   interpreta la serie como expresión regular) y validar el nombre de servicio con
   `identificador_seguro` antes de `systemctl`.

## 6. Lista de comprobación (con su estado)

### Linux · `postinst` y `prerm` (esta parte)

- [x] `sh -n native/src-tauri/linux/postinst` sin errores.
- [x] `sh -n native/src-tauri/linux/prerm` sin errores.
- [x] `postinst` sale con **0** si no existe el binario (probado con
  `STARSEED_AYUDANTE_ORIGEN` a un temporal inexistente).
- [x] La regla de sudoers **no** contiene `NOPASSWD: ALL`, ni `ALL=(ALL)`, ni comodines.
- [x] La regla se valida con `visudo -cf` **antes** de moverla a `/etc/sudoers.d`.
- [x] La regla queda en `0440 root:root`; el binario en `0755 root:root`.
- [x] El binario se instala desde `/usr/lib/starseed-os/resources/starseed-ayudante`.
- [x] `prerm` quita la regla (y su `.tmp`) y el binario; conserva configuración y registros.
- [x] Las rutas admiten variables de entorno para probar sin tocar el sistema:
  `STARSEED_AYUDANTE_ORIGEN`, `STARSEED_AYUDANTE_DESTINO`, `STARSEED_SUDOERS_ARCHIVO`,
  `STARSEED_LOG_DIR`, `STARSEED_CONFIG_DIR`, `STARSEED_RUN_DIR`, `STARSEED_LIB_DIR`,
  `STARSEED_GRUPO`.
- [x] Probado en un directorio temporal: copia, `visudo -cf`, `mv`, permisos y salida 0.

### Windows (d2)

- [x] `hooks.nsh` comprueba `IfFileExists "$INSTDIR\ayudante.exe"` antes de crear el
  servicio. Si falta el exe, omite el servicio en silencio sin MessageBox.
- [x] `hooks.nsh` para y borra el servicio al desinstalar. Además, borra el `.exe` del
  ayudante si existe (líneas 167-172, 174-178).
- [ ] `src/ayudante_windows_logica.rs` con sus pruebas pasando sin declararlo en `lib.rs`
  (hoy ya tiene pruebas; d2 las ejecuta).
- [ ] Binario `ayudante.exe` propio (`[[bin]]`), named pipe con ACL solo para el usuario y
  `PIPE_REJECT_REMOTE_CLIENTS`.
- [ ] `ayudante_instalar`/`ayudante_desinstalar` en `build.rs`, `lib.rs` y capability.

### macOS (d2)

- [x] `ayudante_macos.rs` describe su estado real (LaunchDaemon via launchctl) y sus órdenes.
- [x] `formato_plist()` sustituye `{EXECUTABLE_PATH}` por la ruta real del ayudante.
- [x] `ayudante_ejecutar` exige «acceso al equipo» y nivel administrador.
- [ ] Binario firmado/notarizado en `Contents/Library/LaunchServices/starseed-ayudante` (pendiente Developer ID).
- [x] Crate `ayudante-macos` compila en CI macOS (`.github/workflows/ci.yml` job `cargo-check-sistemas`).
- [x] Plist temporal limpiado tras registro y desregistro.
- [x] Pruebas puras: plist, validadores, lista cerrada (en `ayudante_macos_logica.rs` y `ayudante_macos.rs`).

### Conexión (dirección)

- [ ] Aplicar el diff de §5.1 (`postInstallScript`, `preRemoveScript`, `installerHooks`,
  `files`, `depends: jq`).
- [ ] Aplicar el diff de §5.2 y §5.3 (`COMANDOS_APP`, `allow-ayudante-*`).
- [ ] Aplicar el diff de §5.4 (`mod ayudante_*` y `generate_handler!` por sistema).
- [ ] Verificar `tauri-conf-empaquetado.test.ts` y `contrato-rust.test.ts` en verde tras
  el diff.
- [ ] Cerrar los huecos de §4.3, §4.4 y §5.6 en la fuente del ayudante Linux.
- [ ] Probar el `.deb`/`.rpm` en una máquina limpia: instalar, `sudo starseed-ayudante
  estado`, desinstalar y comprobar que no queda regla ni binario.

## 7. Pruebas y puertas de esta parte

Ejecutado en esta tarea:

```bash
sh -n native/src-tauri/linux/postinst
sh -n native/src-tauri/linux/prerm
shellcheck -s sh native/src-tauri/linux/postinst native/src-tauri/linux/prerm
```

Además, prueba funcional sin root y sin tocar el sistema: con las rutas redirigidas a un
temporal, el `postinst` instala un ayudante de prueba, valida la regla con `visudo -cf`,
deja el binario en `0755` y la regla en `0440`; con el origen inexistente sale con `0` sin
crear nada. El `prerm` elimina regla, `.tmp` y binario y deja el resto.

Pruebas de Windows para `hooks.nsh`:

```bash
python3 -m pytest scripts/puente/test_ayudante_privilegiado.py::TestWindowsHooksNSH -v
```

Las puertas completas de la ola (d2 y dirección):

```bash
python3 -m pytest scripts/puente/test_ayudante_privilegiado.py -q   # d2
npx vitest run src/lib/nativa/__tests__                            # contrato nativo
bash scripts/enjambre/tsc-turno.sh                                 # un solo tsc
```

> El archivo `scripts/puente/test_ayudante_privilegiado.py` es de **d2** (esta parte no lo
> crea: la división de TRM1128B reserva ese archivo a la otra parte).

## 8. Riesgos y conclusión

- **Riesgo alto:** el nivel administrador de `terminal_remota.rs` se ejecuta hoy con
  `sh -c` en el proceso de la app, no por el ayudante. Mientras no se cablee (§4.4), el
  nivel administrador no es root de verdad y no pasa por la lista cerrada del ayudante.
- **Riesgo alto:** `ayudante_ejecutar` de macOS y Windows no exige «acceso al equipo». Un
  origen permitido podría pedir una orden sin que la persona haya dado la concesión. Hay
  que añadir `acceso_equipo::exigir` antes de ejecutar.
- **Riesgo medio:** el ayudante Linux no comprueba `SUDO_UID` contra la sesión de StarSeed
  OS; la frontera actual es el grupo `starseed`. Ver §4.3 y §5.6.
- **Riesgo medio:** Windows no tiene aún binario ni canal con nombre con ACL; el módulo no
  compila. No se inventa: queda documentado lo que falta (§5.5).
- **Riesgo medio:** macOS deja `{EXECUTABLE_PATH}` literal en el plist; el LaunchDaemon no
  arrancaría hasta corregirlo (§5.5).
- **Riesgo bajo:** el registro Linux de órdenes sin `sudo` cae a `/tmp`; se cierra
  invocando siempre con `sudo -n` (§4.5).

**Conclusión:** el visto bueno de Maggasukha ya está dado (28-11). Esta parte (d1)
deja los guiones Linux completos, probados y sin tocar el sistema, y el documento con la
evidencia y el diff exacto. Esta parte (TRM1129W-d3) actualiza el instalador Windows
(`hooks.nsh`) para: (1) omitir el servicio en silencio si falta `ayudante.exe`, y (2) borrar
el `.exe` durante la desinstalación. Los tests pasan: las puertas son
`hooks.nsh` → d2 → dirección. Nada de esta parte enciende el permiso: sigue apagado por
defecto en cada aparato y lo enciende su dueño.
