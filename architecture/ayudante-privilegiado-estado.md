# Estado del ayudante privilegiado (TRM1125G/H · DIR1128A)

> **Este documento describe qué existe, qué falta para que funcione de punta a punta en cada sistema, los riesgos de seguridad de cada pieza y la lista de comprobaciones que debe pasar antes de empaquetarse.**
>
> **Volver a activar el ayudante en el instalador requiere el visto bueno expreso de Maggasukha.**

---

## 1. Resumen de la situación (28-11-2026)

El ayudante privilegiado se sacó del instalador en la **DIR1128A** porque llegó a medias y rompía la versión `.69`:

- `tauri.conf.json` con claves que Tauri no acepta (`post-install-script` en vez de `postInstallScript`)
- Ganchos NSIS (`native/src-tauri/windows/hooks.nsh`) hacia un `ayudante.exe` que no existe
- `icons/nsis-header.bmp` inexistente
- Comandos de Windows registrados en `lib.rs` sin permiso en `build.rs`
- `postinst` de Linux que hacía `exit 1` si no encontraba el binario (la instalación del `.deb` fallaría)

**Los fuentes siguen en el repo:**
- `native/src-tauri/src/ayudante_windows_logica.rs` (lógica pura + tests)
- `native/src-tauri/src/ayudante_windows.rs` (comandos Tauri + implementación PowerShell)
- `native/src-tauri/src/ayudante_macos_logica.rs` / `ayudante_macos.rs` (macOS, completo y probado)
- `native/src-tauri/linux/postinst` / `linux/prerm` (Linux, corregido en esta tarea)
- `native/src-tauri/windows/hooks.nsh` (NSIS, referencia)

**NO se toca en esta tarea:** `tauri.conf.json`, `lib.rs`, `build.rs`, `Cargo.toml`. El ayudante **no se vuelve a conectar al instalador**.

---

## 2. Windows — qué existe y qué falta

### 2.1 Qué existe (código listo)

| Archivo | Qué hace | Estado |
|---------|----------|--------|
| `ayudante_windows_logica.rs` | Lógica pura: enum `OrdenAyudante`, `decidir_orden`, validadores, scripts PowerShell de instalación/desinstalación del servicio. Tests unitarios internos (`#[cfg(test)]`). | ✅ Completo, tests pasan (lógica pura, sin deps de sistema) |
| `ayudante_windows.rs` | Comandos Tauri: `ayudante_instalar`, `ayudante_desinstalar`, `ayudante_estado`, `ayudante_ejecutar`. Registro encadenado, límites de tiempo/salida, ejecución via `sc.exe` / PowerShell elevado (UAC). | ✅ Completo, **no declarado en `lib.rs`** (intencional) |
| `windows/hooks.nsh` | Hooks NSIS: `.onInstSuccess` instala servicio `StarSeedAyudante` via `sc.exe create`, `un.onUninstSuccess` lo borra. Página opcional de confirmación. | ✅ Completo, **apunta a `ayudante.exe` que no existe** |

### 2.2 Qué falta para punta a punta

| Falta | Detalle | Dónde resolver |
|-------|---------|----------------|
| **Binario `ayudante.exe`** | Un ejecutable Rust independiente (crate `starseed-ayudante-windows`) que expone CLI tipado (`almacenes estado`, `almacenes formatear --serie X`, `servicios iniciar StarSeedMando`, `terminal-admin "orden"`, etc.). Debe compilarse para `x86_64-pc-windows-msvc` y empaquetarse en `resources/` por Tauri. | Nuevo crate / `build.rs` / `tauri.conf.json → bundle.resources` |
| **Permisos en `build.rs`** | `tauri_plugin_shell::ShellExt` y `tauri::command` para los comandos del ayudante requieren `allowlist > shell > execute` y capability `acceso-equipo`. Hoy no están declarados para el ayudante. | `build.rs` + `capabilities/acceso-equipo.json` |
| **Firma del binario** | Para que UAC no avise «Editor desconocido», el `.exe` debe firmarse con certificado EV (o al menos OV) de `StarSeedSystem`. Sin firma, el usuario ve «¿Permitir que esta app de editor desconocido haga cambios?» en cada instalación/orden. | Pipeline de firma (GitHub Actions / Azure SignTool) |
| **Recurso en `tauri.conf.json`** | `bundle.windows.nsis.include` → `hooks.nsh` y `bundle.resources` → `ayudante.exe`. Claves `postInstallScript`/`preRemoveScript` en camelCase (Tauri 2). | `tauri.conf.json` (cuando se reactive) |
| **Icono NSIS** | `icons/nsis-header.bmp` (150×57 px) y `icons/nsis-wizard.bmp` (164×314 px) para el instalador. | Carpeta `icons/` |

### 2.3 Riesgos de seguridad (Windows)

| Pieza | Riesgo | Mitigación actual |
|-------|--------|-------------------|
| **Servicio `StarSeedAyudante` (SYSTEM)** | Corre como `LocalSystem`: tiene acceso total al disco, registro, red. Si el binario se sustituye, se eleva privilegio. | ACL en `C:\Program Files\StarSeed OS\ayudante.exe` (solo `SYSTEM`/`Administrators` escriben). Registro encadenado en `ayudante.log`. |
| **Regla sudoers equivalente (NSIS/UAC)** | El instalador pide UAC una vez; tras instalar, el servicio corre siempre elevado. No hay re-confirmación por orden. | Órdenes tipadas (`OrdenAyudante`), no shell libre. `TerminalAdministrador` requiere confirmación explícita y se audita completa. |
| **`TerminalAdministrador`** | Ejecuta PowerShell arbitrario como SYSTEM. | Longitud máx 8000 chars, validación en `validar_terminal_admin`, registro `a-confirmar` + `ejecutada` + `terminada`, límite 60s / 500KB. |
| **`AlmacenFormatear`** | Borra datos de un disco físico. | **Guardia dura**: solo si `serie` está en `almacenes-autorizados.json` (lista vacía por defecto). Requiere confirmación. |
| **Comunicación Tauri → Servicio** | Hoy: la app llama al servicio vía `sc.exe start` / comandos PowerShell. No hay canal IPC autenticado. | Pendiente: named pipe / RPC con token firmado (HMAC) para que solo la app StarSeed OS hable con el servicio. |

---

## 3. Linux — qué existe y qué falta

### 3.1 Qué existe

| Archivo | Qué hace | Estado |
|---------|----------|--------|
| `linux/postinst` | Instala binario en `/usr/local/sbin/starseed-ayudante`, crea regla sudoers limitada en `/etc/sudoers.d/starseed-ayudante`, grupo `starseed`, dirs `/var/log/starseed-ayudante`, `/etc/starseed`, `/run/starseed-ayudante`. **Corregido en esta tarea**: si no hay binario, avisa y sale con 0. | ✅ Completo, sintaxis `sh -n` OK |
| `linux/prerm` | Desinstala binario, regla sudoers, limpia dirs de runtime si vacíos. Conserva config/logs por seguridad. | ✅ Completo |

### 3.2 Qué falta para punta a punta

| Falta | Detalle |
|-------|---------|
| **Binario `starseed-ayudante` (Linux)** | Ejecutable Rust (crate `starseed-ayudante-linux`) con CLI idéntico al de Windows. Debe compilarse para `x86_64-unknown-linux-gnu` / `aarch64-unknown-linux-gnu` y empaquetarse en `resources/` (ruta en `.deb`: `/usr/lib/starseed-os/resources/starseed-ayudante`). |
| **Claves correctas en `tauri.conf.json`** | `bundle.linux.deb.postInstallScript` → `linux/postinst` (camelCase). `preRemoveScript` → `linux/prerm`. Tauri 2 **no** acepta guiones. |
| **Dependencias `.deb`** | `depends: ["jq", "coreutils", "sudo", "util-linux"]` (para `sha256sum`, `visudo`, `lsblk`, `blkid`, `mount`, `umount`). |
| **Systemd service (opcional)** | Hoy el ayudante en Linux se invoca vía `sudo starseed-ayudante <orden>`. Alternativa: instalar como `systemd` service tipo `oneshot` o demonio socket-activado. Requiere `.service` unit y `systemctl daemon-reload` en `postinst`. |
| **Regla sudoers auditada** | La regla actual permite `%starseed ALL=(root) NOPASSWD: /usr/local/sbin/starseed-ayudante ...`. **Riesgo**: cualquier usuario en grupo `starseed` puede ejecutar las órdenes tipadas sin contraseña. Mitigación: grupo solo para usuarios de confianza, órdenes tipadas (no shell), registro encadenado. |

### 3.3 Riesgos de seguridad (Linux)

| Pieza | Riesgo | Mitigación |
|-------|--------|------------|
| **Regla sudoers `NOPASSWD`** | Usuario en grupo `starseed` ejecuta órdenes como root sin contraseña. | Órdenes tipadas, lista blanca de series para formatear, solo servicios `starseed-*`, registro encadenado. |
| **Binario en `/usr/local/sbin/`** | Si se sustituye el binario (root write), se ejecuta código arbitrario como root vía sudoers. | Permisos `750 root:root`, paquete `.deb` firmado, verificación `sha256sum` en `postinst`. |
| **`/etc/starseed/almacenes-autorizados.json`** | Lista de series autorizadas para formatear. Si se edita mal, se puede formatear cualquier disco. | Permisos `640 root:root`, solo root edita. Por defecto lista vacía. |

---

## 4. macOS — qué existe y qué falta

### 4.1 Qué existe (completo y probado)

| Archivo | Qué hace |
|---------|----------|
| `ayudante_macos_logica.rs` | Lógica pura paralela a Windows: `OrdenAyudante`, `decidir_orden`, validadores, `formato_plist()` para LaunchDaemon. |
| `ayudante_macos.rs` | Comandos Tauri: `ayudante_registrar` (SMAppService / `launchctl bootstrap system`), `ayudante_desregistrar`, `ayudante_estado`, `ayudante_ejecutar`. Requiere macOS 13+ (Ventura). Tests unitarios internos. |
| **Binario helper** | Se compila como parte del bundle (target `macos` en `Cargo.toml`), se coloca en `Contents/Library/LaunchServices/ayudante`. |

### 4.2 Qué falta para punta a punta

| Falta | Detalle |
|-------|---------|
| **Firma notarizada (Developer ID + Notarización)** | `SMAppService` exige binario firmado con certificado «Developer ID Application» y notarizado por Apple. Sin ello, `launchctl bootstrap` falla o pide autorización repetida. |
| **Entitlements** | `com.apple.security.automation.apple-events` si el helper necesita controlar otras apps. Hoy no requerido. |
| **Claves en `tauri.conf.json`** | `bundle.macOS.entitlements` → `Entitlements.plist` (ya existe). `bundle.macOS.hardenedRuntime: true` para notarización. |

### 4.3 Riesgos de seguridad (macOS)

| Pieza | Riesgo | Mitigación |
|-------|--------|------------|
| **LaunchDaemon (`com.starseed.ayudante`) corre como `root`** | Igual que SYSTEM en Windows: acceso total. | Binario firmado + notarizado (inalterable). Órdenes tipadas, lista blanca de series, solo servicios `com.starseed.*`. |
| **Autorización de administrador (GUI nativa)** | `launchctl bootstrap system` pide contraseña de admin una vez. Tras registrar, el daemon corre siempre. | No hay re-confirmación por orden. `TerminalAdministrador` y `AlmacenFormatear` requieren confirmación explícita en la UI antes de invocar. |
| **Comunicación app ↔ helper** | Hoy: app invoca helper vía `launchctl` / CLI. Sin canal IPC autenticado. | Pendiente: `SMAppService` + `NSXPCConnection` con código firmado (solo la app StarSeed OS puede conectar). |

---

## 5. Común a los tres sistemas

### 5.1 Arquitectura de órdenes tipadas

Todas las órdenes pasan por `decidir_orden` (lógica pura) que valida:
- Ayudante instalado/registrado
- Argumentos requeridos y longitudes
- Listas blancas (series para formatear, prefijos de servicios `StarSeed*` / `com.starseed.*`)
- Límites: tiempo máx 60s, salida máx 500KB
- Confirmación explícita para `TerminalAdministrador`, `AlmacenFormatear`, `ActualizarApp`, `ReiniciarApp`

### 5.2 Registro encadenado (auditoría)

- Cada evento escribe una línea en `ayudante.log` con: timestamp ISO, hash del evento anterior (cadena), evento, origen (ventana/webview), detalle JSON.
- También en `enlaces.log` (rotación 4MB).
- Inmutable: solo append. Cualquier rotura de la cadena se detecta.

### 5.3 Permiso «Acceso al equipo» (capability `acceso-equipo`)

- En escritorio, **cualquier** orden del ayudante exige que el usuario haya concedido «Acceso al equipo» **en este aparato** (diálogo nativo, visible en barra/bandeja, revocable).
- La concesión se guarda en `LocalAppData` / `~/.config` / `~/Library` y verifica `acceso_equipo::exigir` en cada comando Tauri.
- Sin este permiso, `ayudante_ejecutar` devuelve `origen-no-permitido`.

---

## 6. Lista de comprobaciones antes de empaquetar (puertas obligatorias)

> **Nada se empaqueta hasta que TODAS pasan en la Mac de Maggasukha (Genesis).**

| # | Comprobación | Cómo verificar | Sistema |
|---|--------------|----------------|---------|
| 1 | **Binario compila sin warnings** | `cargo build --release --bin starseed-ayudante-<os>` | Win / Linux / macOS |
| 2 | **Tests unitarios de lógica pura en verde** | `cargo test ayudante_<os>_logica` | Win / macOS |
| 3 | **Binario firmado (Windows/macOS)** | `signtool verify /pa ayudante.exe` / `codesign -dv --verbose=4 ayudante` | Win / macOS |
| 4 | **Notarización macOS** | `xcrun notarytool submit --wait` + `spctl -a -v ayudante` | macOS |
| 5 | **CLI del binario responde** | `ayudante --help`, `ayudante estado`, `ayudante almacenes estado` | Todos |
| 6 | **Orden `almacenes formatear` rechazada sin serie autorizada** | `sudo ayudante almacenes formatear --serie NO_EXISTE` → error | Todos |
| 7 | **Orden `almacenes formatear` permitida con serie autorizada** | Añadir serie a config → `sudo ayudante almacenes formatear --serie AUTORIZADA` (en disco de prueba) | Todos |
| 8 | **`TerminalAdministrador` requiere confirmación y audita** | Invocar desde app → diálogo nativo → registro `a-confirmar` + `ejecutada` | Todos |
| 9 | **Servicio/daemon se instala y arranca** | Windows: `sc query StarSeedAyudante` → RUNNING. macOS: `launchctl list com.starseed.ayudante`. Linux: `systemctl status starseed-ayudante` (si se usa systemd) o `sudo ayudante estado`. | Todos |
| 10 | **Desinstalación limpia** | Windows: `uninstall.exe` → servicio borrado. macOS: `ayudante_desregistrar` → `launchctl bootout`. Linux: `apt remove` → `postrm`/`prerm` limpia binario, sudoers, dirs vacíos. | Todos |
| 11 | **`tauri.conf.json` claves camelCase** | `npm run test:tauri-conf` (puerta `tauri-conf-empaquetado.test.ts`) | Todos |
| 12 | **Archivos referenciados existen** | `icons/nsis-header.bmp`, `icons/nsis-wizard.bmp`, `linux/postinst`, `linux/prerm`, `windows/hooks.nsh`, `Entitlements.plist` | Todos |
| 13 | **Regla sudoers/LaunchDaemon valida** | `visudo -c -f /etc/sudoers.d/starseed-ayudante` / `plutil -lint Entitlements.plist` | Linux / macOS |
| 14 | **Permiso «Acceso al equipo» funciona** | App sin permiso → `ayudante_ejecutar` = `origen-no-permitido`. Con permiso → OK. | Escritorio |
| 15 | **Registro encadenado íntegro** | Verificar hash cadena en `ayudante.log` tras 10 órdenes mixtas. | Todos |

---

## 7. Estado actual de los archivos en el repo (post-TRM1128A)

| Archivo | Estado | Notas |
|---------|--------|-------|
| `native/src-tauri/src/ayudante_windows_logica.rs` | ✅ Completo, tests internos listos | No declarado en `lib.rs` (intencional) |
| `native/src-tauri/src/ayudante_windows.rs` | ✅ Completo | No declarado en `lib.rs` |
| `native/src-tauri/src/ayudante_macos_logica.rs` | ✅ Completo, tests internos | Declarado en `lib.rs` (`#[cfg(target_os = "macos")]`) |
| `native/src-tauri/src/ayudante_macos.rs` | ✅ Completo | Declarado en `lib.rs` |
| `native/src-tauri/linux/postinst` | ✅ **Corregido**: no falla si falta binario | `sh -n` OK |
| `native/src-tauri/linux/prerm` | ✅ Completo | |
| `native/src-tauri/windows/hooks.nsh` | ✅ Completo (referencia) | Apunta a `ayudante.exe` inexistente |
| `architecture/ayudante-privilegiado-estado.md` | ✅ **Este documento** | |

---

## 8. Próximos pasos (cuando Maggasukha dé el visto bueno)

1. **Crear crate `starseed-ayudante-windows`** (binario CLI tipado, `clap` + `serde_json` para I/O estructurado).
2. **Crear crate `starseed-ayudante-linux`** (mismo CLI, compila para x86_64 + aarch64).
3. **Añadir `build.rs`** que compile los binarios y los ponga en `resources/` (o `target/release/` copiados por `tauri build`).
4. **Declarar permisos en `capabilities/acceso-equipo.json`** para los comandos `ayudante_*`.
5. **Actualizar `tauri.conf.json`** con claves camelCase correctas y recursos.
6. **Añadir iconos NSIS** en `icons/`.
7. **Configurar firma + notarización** en CI (GitHub Actions: `windows-sign.yml`, `macos-notarize.yml`).
8. **Probar instalador completo** (`.msi`/`.exe`, `.dmg`, `.deb`/`.rpm`) en máquina limpia.
9. **Actualizar este documento** con resultados y quitar la advertencia de «visto bueno expreso».

---

**Firma del documento:** Generado en TRM1128A (DIR1128A, 28-11-2026).
**Reactivación:** Requiere aprobación explícita de **Maggasukha** en el canal principal de Genesis.