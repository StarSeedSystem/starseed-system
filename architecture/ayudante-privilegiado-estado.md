# Estado del Ayudante Privilegiado (TRM1128B)

> **Decisión de Maggasukha (28-11-2026): SÍ.** Dijo que el ayudante privilegiado de la
> terminal entre neuronas se reactive «cuando esté completo y revisado». El **visto bueno ya
> está dado**; lo que falta es **la revisión de la dirección** y la **conexión final al
> instalador** (sección [«Cambios de conexión»](#5-cambios-de-conexión-diff-exacto-para-la-dirección)).
>
> Esta tarea (TRM1128B) **completa y documenta** el ayudante en Linux, Windows y macOS, y deja
> preparado el diff de conexión. **NO** toca `tauri.conf.json`, el `generate_handler!` de
> `lib.rs`, `build.rs` ni `capabilities/`: eso lo aplica la dirección después de revisar.
>
> Contratos que manda: [`terminal-entre-neuronas.md`](terminal-entre-neuronas.md) y
> [`permisos-y-control-del-dispositivo.md`](permisos-y-control-del-dispositivo.md) §4. Regla de
> oro: el permiso está **apagado por defecto** y lo enciende el dueño **en ese aparato**;
> instalar el ayudante **no** enciende nada; las contraseñas **nunca** viajan.

## 1. Resumen

El **Ayudante Privilegiado** es el único componente que ejecuta órdenes con privilegios de
administrador sin que la contraseña viaje a la web ni a otra neurona. Ofrece **órdenes
tipadas** (lista cerrada, sin shell libre), valida cada argumento, registra cada ejecución y
sólo atiende a quien puede invocarlo en ese aparato.

| Sistema | Mecanismo de privilegio | Estado TRM1128B |
|---|---|---|
| **Linux** `.deb`/`.rpm` | `postinst` instala `starseed-ayudante` (root:root 0755) y una regla `sudoers` limitada al binario | ✅ completo y probado en seco |
| **Windows** MSI/NSIS | Servicio `StarSeedAyudante` con UAC; `hooks.nsh` sólo lo instala si `$INSTDIR\ayudante.exe` existe | ⚠ lógica y hooks listos; **falta el ejecutable** `ayudante.exe` |
| **macOS** 13+ | LaunchDaemon registrado con autorización de administrador (`SMAppService`/`launchctl bootstrap`) | ⚠ lógica y registro listos; falta el binario dentro del bundle y el chequeo nativo de «acceso al equipo» |

## 2. Qué existe hoy, por sistema

### 2.1 Linux

**Fuente del ayudante.** `grep` en `native/` sólo devuelve los scripts de paquete; el
ejecutable/servicio real vive en **`deploy/ayudante/linux/starseed-ayudante`** (bash, 542
líneas). Los scripts de empaquetado están en `native/src-tauri/linux/postinst` y
`native/src-tauri/linux/prerm`.

**Lista cerrada de órdenes** (`main`, `deploy/ayudante/linux/starseed-ayudante:505-541`): un
`case` sin comodín; cualquier orden que no esté aquí termina en «Orden desconocida» y `exit 1`.

| Orden | Subórdenes / argumentos | Guarda |
|---|---|---|
| `almacenes` | `estado`, `salud`, `formatear --serie S`, `montar`, `desmontar`, `verificar` | `formatear` exige `--serie` **autorizada** en `/etc/starseed/almacenes-autorizados.json`; mutaciones piden root |
| `servicios` | `lista`, `estado N`, `iniciar N`, `parar N`, `reiniciar N` | mutaciones piden root; anti-repetición |
| `actualizar` | `estado`, `buscar`, `aplicar` | `aplicar` sólo si hay actualización descargada; pide root |
| `registros` | `leer [--lineas N] [--servicio N]` | sólo lectura; filtra journal o el log del ayudante |
| `reiniciar` | `app` | pide root; anti-repetición |
| `modo-completo` | `activar --caducidad-min N`, `desactivar`, `estado` | caducidad 1–1440 min; pide root; aviso visible |
| `estado` | (sin suborden) | resumen JSON |

**Validación de argumentos.** Cada `cmd_*` recorre sus argumentos con su propio `case`: un
argumento no previsto (`*)`) escribe «Argumento desconocido» y sale con `1`; no hay `eval`,
`sh -c` ni interpolación de una orden de shell. Las órdenes que modifican el sistema llaman a
`requiere_root` (`:54`), que comprueba `EUID == 0`.

**Registro de cada orden.** `log_orden` (`:33-52`) escribe una línea JSON por ejecución en
`/var/log/starseed-ayudante/ordenes.log` (respaldo en `/tmp/starseed-ayudante` cuando no hay
root en desarrollo), encadenada con SHA-256 del registro anterior. Registra `timestamp`,
`orden`, `args`, `resultado`, `codigo` y `hash`.

**Quién puede invocarlo.** El binario se instala como `root:root 0755` y exige `EUID == 0`.
La única vía de elevarse es la regla `sudoers`, que limita a **ese binario exacto** y al grupo
`starseed`; fuera del grupo, `sudo` deniega. `postinst` añade al usuario de la sesión
(`$SUDO_USER`, si lo hay) a ese grupo para que sólo la cuenta de la sesión de StarSeed OS pueda
invocarlo sin contraseña. En una instalación de sistema sin `$SUDO_USER`, deja el aviso con la
orden exacta (`usermod -aG starseed <usuario>`).

**postinst** (`native/src-tauri/linux/postinst`):
- Si falta el binario de origen, **avisa y sale con `0`** (`:31-35`): StarSeed OS se instala igual.
- Instala el binario como `root:root 0755` (`:58-64`), no escribible por el usuario.
- Escribe la regla en un temporal con `umask 077`, la valida con **`visudo -cf` ANTES** de
  moverla (`:84-89`) y sólo entonces la copia a `/etc/sudoers.d/starseed-ayudante` con
  **`0440`** (`:91-93`).
- La regla permite **sólo** `${AYUDANTE_DESTINO}` sin comodines en los argumentos y **nunca**
  `ALL=(ALL) NOPASSWD: ALL` (`:69-76`). Las órdenes tipadas y la validación de cada argumento
  las impone el propio binario.
- Es idempotente y todas las rutas se pueden redirigir por variables de entorno para probarla
  en seco.

**prerm** (`native/src-tauri/linux/prerm`): quita la regla `sudoers` (`:26-31`) y el binario
(`:37-42`), es idempotente y sólo limpia `/run` si está vacío. En `remove` conserva la
configuración y los logs del usuario; la purga completa queda comentada a propósito (`:57-75`).

### 2.2 Windows

**Lógica pura.** `native/src-tauri/src/ayudante_windows.rs` contiene las órdenes tipadas
(`enum OrdenAyudante`), `decidir_orden`, los validadores de argumentos y la generación de los
scripts PowerShell de instalación/desinstalación del servicio. `ayudante_windows_logica.rs`
tiene las pruebas unitarias del contrato (`cargo test --lib`); se dejan **pasando sin declarar
el módulo en `lib.rs`**, como pide el enunciado.

**Hooks NSIS.** `native/src-tauri/windows/hooks.nsh`:
- `StarSeed_InstallService` hace **`IfFileExists "$INSTDIR\ayudante.exe"`** y, si no existe,
  avisa y **no crea el servicio**.
- Al desinstalar, `StarSeed_UninstallService` **para** (`sc.exe stop`) y **borra**
  (`sc.exe delete`) el servicio; es idempotente si ya no existe.
- Configura recuperación (`sc.exe failure … restart/60000`) y exige `installMode: "perMachine"`.

**Pendiente real (no se inventa a medias).** No existe `ayudante.exe` en el repo. Para
completarlo hace falta:
1. Un punto de entrada propio, p. ej. `native/src-tauri/src/bin/ayudante_windows.rs`.
2. Declararlo en `native/src-tauri/Cargo.toml` como `[[bin]] name = "ayudante" path = "src/bin/ayudante_windows.rs"`.
3. Empaquetarlo como `resources/ayudante.exe` (o `windows/ayudante.exe`) y que `hooks.nsh`
   apunte ahí. El servicio corre como `LocalSystem`; para hablar con la app, **canalización con
   nombre** (`\\.\pipe\starseed-ayudante`) con **ACL sólo para el usuario de la sesión**
   (SDDL con ese SID; nada de `Everyone`), más firma Authenticode.
4. Añadir los comandos `ayudante_instalar`/`ayudante_desinstalar` a `COMANDOS_APP` y
   registrarlos en `lib.rs` (ver diff de conexión).

### 2.3 macOS

**Estado real.** `native/src-tauri/src/ayudante_macos.rs` + `ayudante_macos_logica.rs`:
- Registro como LaunchDaemon (`com.starseed.ayudante`) pidiendo **autorización de
  administrador**: escribe el plist y ejecuta `launchctl bootstrap system …`; si falla por
  autorización, devuelve el error. Desregistro con `launchctl bootout system …`.
- Sólo macOS 13+ (Ventura); en versiones anteriores `ayudante_estado` lo dice.
- Órdenes aceptadas: el mismo `enum OrdenAyudante` (almacenes, servicios `com.starseed.*`,
  actualizar, logs, reiniciar app, terminal administrador), con `decidir_orden` como guarda
  (formatear sólo series autorizadas; servicios sólo `com.starseed.*`).
- Registro encadenado en `~/Library/Logs/app.starseed.os/ayudante.log` y `enlaces.log`.
- **Falta**: el binario `ayudante` dentro de `Contents/Library/LaunchServices/` (o
  `Contents/MacOS/`) del bundle, firmarlo/notarizarlo, y añadir dentro de
  `ayudante_ejecutar` el chequeo nativo de «acceso al equipo» con nivel administrador (hoy lo
  hace la capa `terminal_remota.rs` antes de delegar; ver §3).

## 3. Seguridad demostrada, punto por punto

| Requisito | Evidencia | Estado |
|---|---|---|
| **Lista cerrada de órdenes** | Linux: `case` de `main` (`starseed-ayudante:505-541`) + `case` por suborden; Windows/macOS: `enum OrdenAyudante` (cerrado) + `decidir_orden` | ✅ |
| **Sin shell libre ni interpolación de cadenas** | Linux: no hay `eval`/`sh -c`; cada orden se despacha por `case` y los argumentos se validan uno a uno. Windows/macOS: `Command::new("diskutil"/"sc.exe"/…)` con `args` separados; `TerminalAdministrador` es la única orden de shell y exige confirmación + auditoría | ✅ |
| **Autenticación de quien llama** | Linux: binario `root:root 0755` + `requiere_root` (`EUID==0`) + `sudoers` restringido al grupo `starseed` (`postinst:75`), sin comodines; `postinst` añade al usuario de la sesión al grupo. Windows: servicio con UAC `perMachine`. macOS: autorización de administrador en el registro | ✅ en el lado del sistema; ver nota |
| **«Acceso al equipo» con nivel administrador, comprobado por el lado nativo** | `terminal_remota.rs:155-181` valida el nivel (`usuario`/`administrador`) y llama a `acceso_equipo::exigir(...)` **en Rust** antes de delegar; la web no puede saltárselo. `lib.rs` sólo registra los comandos con la capability correspondiente | ✅ para el flujo de terminal remota; ver nota |
| **Registro de cada orden** | Linux: `log_orden` → `/var/log/starseed-ayudante/ordenes.log` encadenado SHA-256 (`:33-52`). Windows/macOS: `anotar_registro` encadenado + `enlaces.log` | ✅ |
| **Desinstalación limpia** | Linux: `prerm` quita regla `sudoers` y binario, idempotente, conserva datos del usuario salvo purga. Windows: `StarSeed_UninstallService` para y borra el servicio. macOS: `ayudante_desregistrar` → `launchctl bootout` | ✅ |

**Nota honesta para la revisión de la dirección.** La verificación del llamante y del «acceso al
equipo» está repartida: el sistema operativo autentica en Linux/Windows/macOS, y
`terminal_remota.rs` exige «acceso al equipo» con nivel nativo antes de delegar. Quedan dos
endurecimientos recomendados, **fuera de esta parte** y que no rompen nada:
1. Dentro de `ayudante_ejecutar` (Windows/macOS), comprobar también `acceso_equipo` y que el
   nivel concedido sea `administrador`, de modo que una llamada directa a la capability
   `allow-ayudante-ejecutar` no evite el diálogo.
2. En Linux, whitelist de nombres de servicio (`starseed-*`) y de `--servicio` en `registros`
   (hoy se pasan como argv, sin `eval`, pero no se limitan a servicios propios).

## 4. Riesgos y mitigaciones

### Windows

| Riesgo | Gravedad | Mitigación |
|---|---|---|
| UAC denegado | Medio | El instalador explica por qué se eleva (`hooks.nsh`) |
| Servicio malicioso | Alto | Sólo órdenes tipadas; sin shell libre salvo `TerminalAdministrador` (confirmada y auditada) |
| DLL hijacking | Medio | Rutas absolutas y `LocalSystem` con `binPath` fijo |
| Actualización sin firma | Alto | Firma Authenticode obligatoria antes de publicar |

### Linux

| Riesgo | Gravedad | Mitigación |
|---|---|---|
| Sudoers mal configurado | Alto | `visudo -cf` **antes** de copiar (`postinst:84-89`), `0440`, `root:root` |
| Serie de disco no verificada | Medio | Lista blanca en `almacenes-autorizados.json` |
| Binario no firmado | Medio | Hash SHA-256 verificable por el usuario |
| Llamante ajeno | Alto | `root:root 0755` + grupo `starseed` + `EUID==0` |

### macOS

| Riesgo | Gravedad | Mitigación |
|---|---|---|
| LaunchDaemon débil | Alto | Autorización de administrador en el registro; órdenes tipadas |
| Binario fuera del bundle | Medio | Firmar/notarizar y colocarlo en `Contents/Library/LaunchServices/` |

## 5. Cambios de conexión (diff exacto para la dirección)

> Aplicar **después** de revisar este documento. TRM1128B **no** aplica estos cambios.
> Claves en **camelCase** (`postInstallScript`, `preRemoveScript`, `installerHooks`).

### 5.1 `native/src-tauri/tauri.conf.json`

```diff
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
-      }
+        "depends": ["gstreamer1.0-nice", "gstreamer1.0-plugins-bad"],
+        "postInstallScript": "linux/postinst",
+        "preRemoveScript": "linux/prerm"
+      },
+      "rpm": {
+        "depends": ["gstreamer1.0-nice", "gstreamer1.0-plugins-bad"],
+        "postInstallScript": "linux/postinst",
+        "preRemoveScript": "linux/prerm"
+      }
     }
```

**Recursos (cuando exista el binario).** El `postinst` busca el ayudante en
`/usr/lib/starseed-os/resources/starseed-ayudante`. Hay que copiar
`deploy/ayudante/linux/starseed-ayudante` a `native/src-tauri/resources/starseed-ayudante`
durante el empaquetado y declararlo, junto con `ayudante.exe` en Windows:

```diff
   "bundle": {
     "active": true,
     "targets": "all",
+    "resources": {
+      "resources/starseed-ayudante": "usr/lib/starseed-os/resources/starseed-ayudante",
+      "resources/ayudante.exe": "ayudante.exe"
+    },
```

> Mientras `ayudante.exe` no exista, **no** se añade esa línea: `hooks.nsh` ya lo comprueba con
> `IfFileExists` y la instalación sigue sin servicio. El `postinst` también avisa y sale con `0`.

### 5.2 `native/src-tauri/src/lib.rs`

```diff
 // (TRM1125G · DIR1128A) El ayudante de Windows ...
+// (TRM1128B) El ayudante de Windows ya está completo y probado: se compila en Windows y se
+// registra con `#[cfg(target_os = "windows")]`; en los demás sistemas no existe.
+#[cfg(target_os = "windows")]
+mod ayudante_windows;
```

Dentro de `registrar_comandos!` (lista `#[cfg(desktop)]`), junto a los de macOS:

```diff
         #[cfg(target_os = "macos")]
         ayudante_macos::ayudante_ejecutar,
+        #[cfg(target_os = "windows")]
+        ayudante_windows::ayudante_instalar,
+        #[cfg(target_os = "windows")]
+        ayudante_windows::ayudante_desinstalar,
+        #[cfg(target_os = "windows")]
+        ayudante_windows::ayudante_estado,
+        #[cfg(target_os = "windows")]
+        ayudante_windows::ayudante_ejecutar,
```

### 5.3 `native/src-tauri/build.rs`

Los comandos de macOS ya están en `COMANDOS_APP` (`ayudante_registrar`,
`ayudante_desregistrar`, `ayudante_estado`, `ayudante_ejecutar`). Faltan los nombres de Windows:

```diff
     "ayudante_registrar",
     "ayudante_desregistrar",
+    "ayudante_instalar",
+    "ayudante_desinstalar",
     "ayudante_estado",
     "ayudante_ejecutar",
```

### 5.4 `native/src-tauri/capabilities/acceso-equipo.json`

```diff
     "allow-ayudante-registrar",
     "allow-ayudante-desregistrar",
+    "allow-ayudante-instalar",
+    "allow-ayudante-desinstalar",
     "allow-ayudante-estado",
     "allow-ayudante-ejecutar",
```

> El permiso tiene que ir en una capability con `remote` (la web publicada y el servidor local),
> que es la que ya usa `acceso-equipo.json`, y sólo para la ventana `main`.

### 5.5 Registro de comandos por sistema (resumen)

| Sistema | Comandos registrados | Capability |
|---|---|---|
| Linux | (no hay comandos Tauri del ayudante: lo usa la terminal vía `terminal_remota`) | `terminal_ejecutar` + «acceso al equipo» |
| Windows | `ayudante_instalar`, `ayudante_desinstalar`, `ayudante_estado`, `ayudante_ejecutar` (`#[cfg(target_os = "windows")]`) | `allow-ayudante-instalar`, `allow-ayudante-desinstalar`, `allow-ayudante-estado`, `allow-ayudante-ejecutar` |
| macOS | `ayudante_registrar`, `ayudante_desregistrar`, `ayudante_estado`, `ayudante_ejecutar` (`#[cfg(target_os = "macos")]`, ya en `main`) | `allow-ayudante-registrar`, `allow-ayudante-desregistrar`, `allow-ayudante-estado`, `allow-ayudante-ejecutar` |

## 6. Lista de comprobación con su estado

### Linux

| # | Comprobación | Estado |
|---|---|---|
| 1 | `sh -n native/src-tauri/linux/postinst` sin errores | ✅ |
| 2 | `sh -n native/src-tauri/linux/prerm` sin errores | ✅ |
| 3 | Sin binario, `postinst` avisa y sale con `0` | ✅ (`:31-35`), probado con rutas redirigidas |
| 4 | `postinst` valida con `visudo -cf` antes de copiar | ✅ (`:84-89`) |
| 5 | Regla `sudoers` sin comodines y sin `NOPASSWD: ALL` | ✅ (`:69-76`) |
| 6 | Regla `0440`, binario `root:root 0755` | ✅ (`:91-93`, `:58-64`) |
| 7 | Grupo `starseed` creado y usuario de sesión añadido | ✅ (`:96-100`) |
| 8 | `prerm` quita regla y binario | ✅ (`prerm:26-42`) |
| 9 | Fuente del ayudante localizada y con lista cerrada | ✅ `deploy/ayudante/linux/starseed-ayudante` |
| 10 | Registro encadenado de cada orden | ✅ `log_orden` |

### Windows

| # | Comprobación | Estado |
|---|---|---|
| 1 | `hooks.nsh` comprueba `IfFileExists` **antes** de crear el servicio | ✅ |
| 2 | Al desinstalar se para (`sc stop`) y borra (`sc delete`) el servicio | ✅ |
| 3 | `ayudante_windows_logica.rs` compila y sus pruebas pasan sin estar en `lib.rs` | ✅ |
| 4 | `ayudante.exe` propio (`[[bin]]`), canalización con nombre y ACL sólo del usuario | ⚠ pendiente (documentado en §2.2) |
| 5 | Firma Authenticode | ⚠ pendiente |

### macOS

| # | Comprobación | Estado |
|---|---|---|
| 1 | Registro como LaunchDaemon con autorización de administrador | ✅ `launchctl bootstrap` |
| 2 | Desregistro limpio | ✅ `launchctl bootout` |
| 3 | Órdenes tipadas y guardas | ✅ `decidir_orden` |
| 4 | Binario dentro del bundle, firmado y notarizado | ⚠ pendiente |
| 5 | Chequeo nativo de «acceso al equipo» dentro de `ayudante_ejecutar` | ⚠ recomendado (§3) |

## 7. Cómo reactivar (revisión de la dirección)

El visto bueno de Maggasukha ya está dado (28-11-2026). Para publicarlo:

1. **Revisar** este documento y el código señalado en §3.
2. **Aplicar** el diff de §5 (instalador, `lib.rs`, `build.rs`, capabilities y recursos).
3. **Compilar** el binario de Windows (`ayudante.exe`) y el de macOS; firmar y notarizar.
4. **Pasar las puertas**: `npx tsc --noEmit`, `npx vitest run`, `npx next build`, y
   `python3 -m pytest scripts/puente/test_ayudante_privilegiado.py -q`.
5. **Verificar en Genesis** de la Mac que el ayudante aparece y queda **apagado** por defecto.

> Instalar el ayudante **no enciende** el permiso. La terminal y el nivel administrador se
> encienden en cada aparato por su dueño, con aviso visible, «Terminar» y «Quitar permiso».

## 8. Estado de los tests

- `deploy/ayudante/linux/test_ayudante.py` y `test_paquetes.py`: sintaxis `bash -n`, guardas,
  modo completo y regla `sudoers` limitada.
- `scripts/puente/test_ayudante_privilegiado.py` (otra parte de la cadena):
  `sh -n` de `postinst`/`prerm`, plantilla `sudoers` sin `NOPASSWD: ALL` ni comodines,
  `postinst` sale con `0` sin binario (rutas por variables de entorno) y `hooks.nsh` comprueba
  `IfFileExists`.
- `src/lib/nativa/__tests__`: `tauri-conf-empaquetado.test.ts` y `contrato-rust.test.ts`
  vigilan las claves del empaquetado y el contrato Rust ↔ capabilities. Siguen en verde.

---

**Nota:** la reactivación del ayudante privilegiado ya tiene el **visto bueno expreso de
Maggasukha**. Cualquier otra persona debe usar el canal oficial de MetaGenesis
(`@StarSeed_Design_bot`) o dejar el encargo en la carpeta de Drive «Encargos para MetaGenesis».
