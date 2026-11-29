# Estado del Ayudante Privilegiado (TRM1125G/H · DIR1128A)

> **Estado actual**: Fuentes en el repo, **NO compilado ni empaquetado**. La .69 falló porque el instalador referenciaba archivos inexistentes y claves inválidas en `tauri.conf.json`. Esta tarea documenta qué existe, qué falta y los riesgos. **Volver a activarlo requiere el visto bueno expreso de Maggasukha.**

---

## 1. Qué existe en el repo

| Archivo | Qué hace | Estado |
|---------|----------|--------|
| `native/src-tauri/src/ayudante_windows_logica.rs` | Lógica pura (validación, decisión, scripts PowerShell). Tests unitarios internos. | ✅ Completo, pruebas en verde (lógica pura) |
| `native/src-tauri/src/ayudante_windows.rs` | Registro como servicio Windows, comandos Tauri (`ayudante_instalar`, `ayudante_ejecutar`, etc.), ejecución PowerShell. | ✅ Completo, **NO declarado en `lib.rs`** |
| `native/src-tauri/windows/hooks.nsh` | Hooks NSIS: instala/desinstala servicio `StarSeedAyudante` en `.onInstSuccess` / `un.onUninstSuccess`. Verifica UAC, `ayudante.exe` presente. | ✅ Completo |
| `native/src-tauri/linux/postinst` | Instala `starseed-ayudante` (bash) en `/usr/local/sbin`, crea regla sudoers limitada, grupo `starseed`. **Si el binario no está, avisa y sale 0**. | ✅ Completo |
| `native/src-tauri/linux/prerm` | Limpia sudoers, binario, directorios runtime. Idempotente. | ✅ Completo |
| `native/src-tauri/src/ayudante_macos_logica.rs` + `ayudante_macos.rs` | Homólogo macOS (SMAppService). Declarado en `lib.rs` con `#[cfg(target_os = "macos")]`. | ✅ Compilado y empaquetado en macOS |

---

## 2. Qué FALTA para funcionar de punta a punta

### 2.1 Binario del ayudante Windows (`ayudante.exe`)

| Falta | Detalle |
|-------|---------|
| **Crate independiente** | `ayudante.exe` debe ser un binario Rust **separado** (no `starseed-native`). Se compila como `cdylib`/`bin` propio, se firma y se incluye como **recurso** en el instalador NSIS (junto a `starseed-native.exe`). |
| **Entrada en `Cargo.toml`** | `[[bin]] name = "ayudante" path = "src/ayudante_main.rs"` (nuevo `main` mínimo que arranca el servicio Windows y escucha órdenes por named pipe / RPC). |
| **Firma Authenticode** | Requerida para UAC limpio y para que `sc.exe create` no dé avisos. Clave en `~/.starseed/env` (`WINDOWS_CODESIGN_CERT`, `WINDOWS_CODESIGN_PWD`). |
| **Inclusión en NSIS** | `File "..\target\release\ayudante.exe"` en la sección de instalación; `$INSTDIR\ayudante.exe` referenciado en `hooks.nsh` (`STARSEED_AYUDANTE_EXE`). |
| **Compilación en CI** | `cargo build --bin ayudante --release` en el job `native-build.yml` (Windows runner) **antes** de `cargo tauri build`. |

### 2.2 Permisos en `build.rs` y capabilities

| Falta | Detalle |
|-------|---------|
| `allow-ayudante-instalar` | Capability para `ayudante_instalar` (requiere `acceso-equipo` + ventana principal + origen permitido). |
| `allow-ayudante-ejecutar` | Capability para `ayudante_ejecutar` (órdenes tipadas). |
| `allow-ayudante-estado` | Capability para `ayudante_estado` (solo lectura). |
| Registro en `capabilities/acceso-equipo.json` | Añadir los tres permisos arriba al array `permissions` del capability `acceso-equipo` (o uno dedicado `ayudante-privilegiado`). |
| `build.rs` | Embeber `tauri.conf.json` correcto (ya está); **no** añadir claves inválidas. |

### 2.3 Claves correctas en `tauri.conf.json` (Linux)

| Clave | Valor | Nota |
|-------|-------|------|
| `bundle.linux.deb.postInstallScript` | `"linux/postinst"` | **camelCase** (no `post-install-script`). |
| `bundle.linux.deb.preRemoveScript` | `"linux/prerm"` | **camelCase**. |
| `bundle.linux.rpm.postInstallScript` | `"linux/postinst"` | Igual. |
| `bundle.linux.rpm.preRemoveScript` | `"linux/prerm"` | Igual. |

> La prueba `tauri-conf-empaquetado.test.ts` ya valida esto (puerta obligatoria).

### 2.4 Firma y empaquetado

| Plataforma | Qué falta |
|------------|-----------|
| **Windows** | Firma Authenticode de `ayudante.exe` y `starseed-native.exe`. NSIS `SignTool` en CI. |
| **Linux (.deb/.rpm)** | Firma `dpkg-sig` / `rpmsign` con clave GPG del repo. `postinst`/`prerm` van dentro del paquete firmado. |
| **macOS** | Ya funciona (SMAppService, firma notarizada). |

---

## 3. Riesgos de seguridad por pieza

| Pieza | Riesgo | Mitigación actual / pendiente |
|-------|--------|-------------------------------|
| **Regla sudoers (Linux)** | Concede `NOPASSWD` a grupo `starseed` para órdenes concretas. Si un atacante entra en el grupo, ejecuta esas órdenes sin contraseña. | **Lista blanca estricta** en `postinst`: solo órdenes tipadas (`almacenes estado`, `almacenes formatear --serie *`, etc.). **Sin `ALL`, sin shell libre**. Auditar `/etc/sudoers.d/starseed-ayudante` tras instalar. |
| **Servicio Windows (SYSTEM)** | Corre como `LocalSystem`: acceso total al disco, registro, red. Comprometer el servicio = control total. | **Órdenes selladas**: firma + anti-repetición + topes de ritmo (lógica pura en `ayudante_windows_logica.rs`). **Solo órdenes tipadas**, `TerminalAdministrador` audita completa. **Registro encadenado** en `ayudante.log` + `enlaces.log`. **UAC obligatorio** para instalar/desinstalar. |
| **`TerminalAdministrador`** | Ejecuta PowerShell arbitrario como SYSTEM. | **Confirmación obligatoria** por orden. **Límite 8000 chars**. **Registro completo** (orden + salida + código). **Solo si `ayudante_registrado=true`**. |
| **`AlmacenFormatear`** | Borra datos irreversiblemente. | **Serie autorizada obligatoria** (lista en config firmada). **Confirmación obligatoria**. **Solo formatos Windows** (NTFS, ReFS, exFAT, FAT32). |
| **Instalación NSIS (UAC)** | Instalador pide admin; si el usuario acepta ciegamente, servicio SYSTEM queda instalado. | **Página opcional** en NSIS (`STARSEED_SERVICE_PAGE`) para confirmar. **Verificación `ayudante.exe` existe** antes de crear servicio. |
| **Binario `ayudante.exe` no firmado / suplantado** | Ataque de suplantación: binario malicioso en `$INSTDIR`. | **Firma Authenticode verificada** al instalar (NSIS `VerifySignature`). **Hash SHA-256** en `tauri.conf.json` → updater lo verifica. |
| **Grupo `starseed` (Linux)** | Cualquier usuario en el grupo usa el ayudante sin contraseña. | **Documentación clara**: `usermod -a -G starseed $USER` es acción deliberada del admin/usuario. **No se añade automáticamente**. |

---

## 4. Lista de comprobaciones antes de empaquetar (puerta de empaquetado)

> Todas deben pasar en CI **antes** de `cargo tauri build`.

| # | Comprobación | Cómo se verifica |
|---|--------------|------------------|
| 1 | `tauri.conf.json` sin claves con guiones (camelCase) | `npx vitest run src/lib/nativa/__tests__/tauri-conf-empaquetado.test.ts` |
| 2 | Archivos referenciados en `tauri.conf.json` existen | Misma prueba (`rutasQueFaltan`) |
| 3 | `linux/postinst` sintaxis `sh -n` | `sh -n native/src-tauri/linux/postinst` |
| 4 | `linux/prerm` sintaxis `sh -n` | `sh -n native/src-tauri/linux/prerm` |
| 5 | `windows/hooks.nsh` compila con `makensis` (dry-run) | `makensis -V0 -NOCD -DTEST native/src-tauri/windows/hooks.nsh` |
| 6 | Tests unitarios `ayudante_windows_logica.rs` en verde | `cargo test --lib ayudante_windows_logica` (en Windows runner) |
| 7 | Tests unitarios `ayudante_macos_logica.rs` en verde | `cargo test --lib ayudante_macos_logica` (en macOS runner) |
| 8 | Binario `ayudante.exe` compila y firma | `cargo build --bin ayudante --release` + `signtool verify` |
| 9 | Binario `starseed-ayudante` (Linux) compila y pasa `bash -n` | `cargo build --bin starseed-ayudante --release` + `bash -n` |
| 10 | Capabilities incluyen `allow-ayudante-*` | `grep allow-ayudante capabilities/acceso-equipo.json` |
| 11 | `build.rs` no inyecta claves inválidas en `tauri.conf.json` | Revisión manual / diff contra plantilla |
| 12 | Instalador NSIS incluye `ayudante.exe` y hooks | `makensis /NOUI installer.nsi` → verificar `$INSTDIR\ayudante.exe` |
| 13 | Paquete `.deb` instala `postinst`/`prerm` y **sale 0 sin binario** | `dpkg-deb -x` + simular instalación sin binario |
| 14 | Firma GPG / Authenticode válida en artefactos finales | `gpg --verify` / `signtool verify` en CI |
| 15 | **Visto bueno explícito de Maggasukha** | Comentario en PR / issue con 👍 de Maggasukha |

---

## 5. Activación futura

> **Regla permanente (DIR1128A):** El ayudante privilegiado **NO se vuelve a conectar al instalador** hasta que Maggasukha dé su visto bueno expreso (por escrito en el PR / issue / chat principal `GENESIS · StarSeed OS`).

Pasos cuando se autorice:
1. Crear crate/bin `ayudante` (Windows) y `starseed-ayudante` (Linux) con sus `main` mínimos.
2. Añadir permisos `allow-ayudante-*` en `capabilities/acceso-equipo.json` y `build.rs`.
3. Firmar binarios (Authenticode / GPG) en CI.
4. Incluir `ayudante.exe` en NSIS, `starseed-ayudante` en `resources/` del bundle Linux.
5. Pasar **todas** las comprobaciones de la §4.
6. Maggasukha aprueba el PR → merge a `main` → CI publica instaladores firmados.

---

## 6. Referencias cruzadas

- `architecture/terminal-entre-neuronas.md` — Contrato de órdenes tipadas.
- `architecture/permisos-y-control-del-dispositivo.md` §4 — «Acceso al equipo», registro encadenado, confirmaciones.
- `architecture/encargos-chats-metagenesis.md` — Cómo encargar trabajo a MetaGenesis (plantilla de alcance).
- `memory/orquestacion-economica.md` §9 — Jev decide, no escribe (veredictos de tareas bloqueadas).
- `native/src-tauri/src/ayudante_windows_logica.rs` — Lógica pura + tests.
- `native/src-tauri/src/ayudante_windows.rs` — Pegamento Tauri + servicio Windows.
- `native/src-tauri/windows/hooks.nsh` — Hooks NSIS.
- `native/src-tauri/linux/postinst` / `prerm` — Scripts Debian/RPM.
- `src/lib/nativa/__tests__/tauri-conf-empaquetado.test.ts` — Puerta de empaquetado.