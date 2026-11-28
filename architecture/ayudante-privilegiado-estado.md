# Estado del Ayudante Privilegiado (TRM1128A)

**Fecha:** 2026-11-28  
**Contexto:** La dirección (DIR1128A) sacó el ayudante del instalador porque llegó a medias y rompía la .69. Esta tarea NO vuelve a conectar nada al instalador: solo documenta, arregla el `postinst` de Linux y deja las pruebas de la lógica Windows pasando.

---

## 1. Qué existe en el repo (fuentes)

### Linux (Debian/Ubuntu via .deb/.rpm)
| Archivo | Qué hace | Estado |
|---------|----------|--------|
| `native/src-tauri/linux/postinst` | Instala `starseed-ayudante` (binario bash) en `/usr/local/sbin/`, crea regla `sudoers` limitada en `/etc/sudoers.d/starseed-ayudante`, directorios `/var/log/starseed-ayudante`, `/etc/starseed`, `/run/starseed-ayudante`, `/var/lib/starseed`, archivo `almacenes-autorizados.json` y `version`. Valida sintaxis del ayudante con `bash -n` y `visudo -c`. | ✅ Completo y funcional |
| `native/src-tauri/linux/prerm` | Desinstala: quita regla sudoers, elimina binario, limpia directorios de runtime si están vacíos. Conserva config y logs por seguridad. | ✅ Completo y funcional |

**Binario del ayudante Linux (`starseed-ayudante`):** Script bash que implementa las órdenes tipadas (almacenes, servicios, actualizar, logs, reiniciar, terminal admin). **NO está en el repo** — debe compilarse/empaquetarse como recurso en `resources/starseed-ayudante` por el proceso de build de Tauri (falta cableado en `tauri.conf.json` → `bundle.linux.deb.files` / `bundle.linux.rpm.files`).

### Windows (NSIS via Tauri)
| Archivo | Qué hace | Estado |
|---------|----------|--------|
| `native/src-tauri/src/ayudante_windows_logica.rs` | Lógica pura (sin Tauri ni E/S): tipos `OrdenAyudante`, `ParametrosOrden`, `DecisionAyudante`, `LimitesAyudante`; funciones `decidir_orden`, `validar_formatear`, `validar_montar`, `validar_logs`, `validar_terminal_admin`, `script_instalacion_servicio`, `script_desinstalacion_servicio`. Incluye **23 pruebas unitarias** bajo `#[cfg(test)]`. | ✅ Completo y testeado |
| `native/src-tauri/src/ayudante_windows.rs` | Capa Tauri: comandos `ayudante_instalar`, `ayudante_desinstalar`, `ayudante_estado`, `ayudante_ejecutar`; ejecución de órdenes vía PowerShell desde el servicio Windows (SYSTEM); registro encadenado en `LOCALAPPDATA/StarSeed OS/Logs/ayudante.log`. | ✅ Completo (pero NO declarado en `lib.rs`) |
| `native/src-tauri/windows/hooks.nsh` | Hooks NSIS: `.onInstSuccess` instala servicio `StarSeedAyudante` vía `sc.exe create`; `un.onUninstSuccess` desinstala; funciones `StarSeed_InstallService`, `StarSeed_UninstallService`, `StarSeed_StartService`, `StarSeed_StopService`, verificación de existencia/estado. Página opcional de confirmación. | ✅ Completo |

**Binario del ayudante Windows (`ayudante.exe`):** Ejecutable independiente (service host) que el instalador NSIS coloca junto a la app principal. **NO está en el repo** — debe compilarse como crate separado (`ayudante` en `Cargo.toml` workspace) y empaquetarse como recurso. Falta configuración en `tauri.conf.json` → `bundle.windows.nsis.include` (ya apunta a `hooks.nsh`) y `bundle.resources` para incluir `ayudante.exe`.

### Capabilities / Permisos Tauri
- `native/src-tauri/capabilities/acceso-equipo.json` — declara comandos `ayudante_instalar`, `ayudante_desinstalar`, `ayudante_estado`, `ayudante_ejecutar` para ventana `main` con origen permitido. **Existe pero no se usa** porque el módulo no está declarado en `lib.rs`.
- `build.rs` — **FALTAN** permisos `allow-ayudante-*` para registrar los comandos en el manifiesto de capacidades de Tauri 2.

---

## 2. Qué falta para funcionar de punta a punta

### Linux
| Falta | Detalle |
|-------|---------|
| Binario `starseed-ayudante` empaquetado | Debe estar en `native/src-tauri/resources/starseed-ayudante` (bash script). El `postinst` lo espera en `/usr/lib/starseed-os/resources/starseed-ayudante` (vía `bundle.linux.deb.files` / `bundle.linux.rpm.files` en `tauri.conf.json`). |
| Claves correctas en `tauri.conf.json` | `bundle.linux.deb.postInstallScript` (no `post-install-script`), `bundle.linux.deb.preRemoveScript` (apunta a `linux/prerm`). La prueba `tauri-conf-empaquetado.test.ts` ya valida esto. |
| Firma del paquete `.deb` | `dpkg-sig` o `debsigs` con clave GPG del proyecto para distribución oficial. |
| Dependencia `jq` declarada | El `postinst` usa `jq` para validar `almacenes-autorizados.json`; debe ir en `depends` del `.deb`. |

### Windows
| Falta | Detalle |
|-------|---------|
| Crate `ayudante` compilado a `ayudante.exe` | Proyecto Cargo separado (`native/src-tauri/ayudante/Cargo.toml`) que usa la lógica de `ayudante_windows_logica.rs` y expone un `main` que registra el servicio Windows y atiende peticiones (named pipe / HTTP local). |
| `ayudante.exe` incluido como recurso | `tauri.conf.json` → `bundle.resources` debe listar `ayudante.exe` para que NSIS lo coloque en `$INSTDIR\ayudante.exe`. |
| Permisos en `build.rs` | `tauri::build::allow_ayudante_instalar()`, `allow_ayudante_desinstalar()`, `allow_ayudante_estado()`, `allow_ayudante_ejecutar()` para que Tauri 2 los incluya en el manifiesto de capacidades. |
| Declaración del módulo en `lib.rs` | `mod ayudante_windows;` y `mod ayudante_windows_logica;` (o reexport público) — **SOLO cuando se vuelva a activar**. |
| Firma del instalador NSIS | `signtool` con certificado EV (Extended Validation) para evitar SmartScreen. |

### Común (ambos)
| Falta | Detalle |
|-------|---------|
| Integración en `tauri.conf.json` | `bundle.linux.deb.files`, `bundle.linux.rpm.files`, `bundle.windows.nsis.include`, `bundle.resources` — rutas correctas a binarios y scripts. |
| Tests de integración | Verificar que el instalador resultante (`.deb`, `.exe`) instala el ayudante, registra el servicio/regla sudoers y responde a `ayudante_estado` / `starseed-ayudante estado`. |
| CI/CD | Pipeline que compile `ayudante.exe` (Windows runner), empaquete `.deb` (Linux runner), firme ambos y publique en GitHub Releases. |

---

## 3. Riesgos de seguridad por pieza

### Linux: Regla sudoers (`/etc/sudoers.d/starseed-ayudante`)
- **Qué concede:** Grupo `starseed` puede ejecutar `/usr/local/sbin/starseed-ayudante` **SIN contraseña** solo con las órdenes y argumentos listados (almacenes estado/salud/formatear/montar/desmontar/verificar, servicios lista/estado/iniciar/parar/reiniciar solo `StarSeed*`, actualizar, logs, reiniciar app, modo-completo, terminal admin con validación de longitud).
- **Riesgo:** Si un atacante logra añadir su usuario al grupo `starseed` (requiere root), gana ejecución de esas órdenes tipadas. **Mitigación:** La regla usa `NOPASSWD` pero **NO concede `ALL` ni shell libre**; `TerminalAdministrador` valida longitud ≤ 8000 chars y se audita completa; `AlmacenFormatear` exige serie en lista autorizada (`/etc/starseed/almacenes-autorizados.json` solo editable por root).
- **Superficie:** El binario `starseed-ayudante` (bash) debe ser inmutable (`chmod 750`, owner `root:root`) y validar su propia integridad (hash SHA256 guardado en `/etc/starseed/version`).

### Windows: Servicio `StarSeedAyudante` (SYSTEM + UAC)
- **Qué concede:** Servicio corriendo como `LOCAL SYSTEM` que ejecuta PowerShell con comandos tipados. La instalación requiere UAC (elevación a administrador) vía `Start-Process -Verb RunAs`.
- **Riesgo:** Servicio SYSTEM es el privilegio máximo en Windows. Si el IPC (named pipe / HTTP local) no valida correctamente el origen, cualquier proceso local podría enviar órdenes. **Mitigación:** `ayudante_windows.rs` valida `webview.label() == "main"` y `origen_permitido()` (vía `prestamo_ventana_logica::origen_puede_prestar`); cada ejecución se registra en log encadenado con hash previo; `TerminalAdministrador` requiere confirmación explícita y valida longitud.
- **Superficie:** El ejecutable `ayudante.exe` debe estar firmado (Authenticode) y su hash verificado al instalar; el servicio tiene recuperación automática (`sc.exe failure ... restart`) que podría ser abusada si el binario se reemplaza (mitigado por firma y ACLs en `$INSTDIR`).

### Común: Principio de menor privilegio
- El ayudante **NUNCA** concede root/SYSTEM libre. Solo órdenes tipadas, validadas, auditadas y con confirmación en operaciones destructivas (formatear, terminal admin, actualizar, reiniciar).
- Permiso **apagado por defecto**: el usuario debe instalar explícitamente el ayudante desde Genesis/PoliGenesis en cada aparato (acción consciente, UAC/sudo visible).
- Contraseñas **nunca viajan**: ni en logs, ni en argumentos, ni en red.

---

## 4. Lista de comprobaciones antes de empaquetar

### Validaciones de configuración (automáticas)
- [ ] `tauri.conf.json` pasa `tauri-conf-empaquetado.test.ts` (claves camelCase, archivos existen, iconos declarados).
- [ ] `sh -n native/src-tauri/linux/postinst` y `sh -n native/src-tauri/linux/prerm` sin errores.
- [ ] `visudo -c -f` valida la regla sudoers generada por `postinst` (test unitario en CI).
- [ ] `cargo test --lib ayudante_windows_logica` — 23 pruebas en verde.
- [ ] `cargo check` en todo el workspace Tauri compila sin warnings.

### Validaciones de binarios
- [ ] `starseed-ayudante` (Linux) es script bash válido, `shellcheck` limpio, responde a `--help` y `estado`.
- [ ] `ayudante.exe` (Windows) compila en `release`, firma Authenticode válida, `sc.exe create` + `Start-Service` funciona en VM limpia.
- [ ] Hash SHA256 de ambos binarios registrado en `CHECKSUMS.txt` del release.

### Validaciones de instalador
- [ ] `.deb` instala en Ubuntu 22.04/24.04 limpio: `postinst` crea regla sudoers, binario en `/usr/local/sbin/`, grupo `starseed`, directorios; `starseed-ayudante estado` devuelve 0.
- [ ] `.deb` desinstala (`apt remove`): `prerm` quita regla sudoers y binario; `purge` opcional limpia config/logs.
- [ ] `.exe` (NSIS) instala en Windows 10/11 limpio: UAC pedido, servicio `StarSeedAyudante` creado e iniciado (`sc query` = RUNNING); `ayudante_estado` desde la app devuelve `instalado: true`.
- [ ] `.exe` desinstala: servicio detenido y borrado (`sc delete`); archivos removidos.

### Validaciones de seguridad
- [ ] Regla sudoers: `sudo -l -g starseed` muestra **solo** las 21 líneas permitidas, sin `ALL`.
- [ ] Servicio Windows: `sc qc StarSeedAyudante` muestra `BINARY_PATH_NAME` firmado, `START_TYPE` = AUTO, `SERVICE_ACCOUNT` = LocalSystem.
- [ ] Logs encadenados: hash previo verificado en cada línea; rotación a 4 MB funciona.
- [ ] `almacenes-autorizados.json` vacío por defecto (nadie puede formatear hasta configurar).

### Validaciones de firma y distribución
- [ ] Paquete `.deb` firmado con `dpkg-sig -k <keyid> --sign builder`.
- [ ] Instalador `.exe` firmado con `signtool sign /tr <timestamp> /fd sha256`.
- [ ] Claves GPG / certificado EV almacenadas en HSM / GitHub Secrets (nunca en repo).

---

## 5. Reactivación: Requiere visto bueno expreso de Maggasukha

> **REGLA PERMANENTE (DIR1128A, 2026-11-28):** El ayudante privilegiado **NO volverá a conectarse al instalador** ni se activará en ningún canal (estable, beta, nightly) sin la aprobación **expresa, por escrito y fechada** de **Maggasukha** en el canal principal de Genesis (`starseed-puente decir "…" --tipo aviso --tarea TRM1128A-reactivacion`). Cualquier intento de merge que lo reactive sin ese visto bueno será revertido por el director de turno.

**Pasos para reactivar (cuando se autorice):**
1. Maggasukha da el visto bueno en el canal principal.
2. Se crea tarea en cola `direccion-1128` con alcance: cablear binarios en `tauri.conf.json`, declarar módulos en `lib.rs`, añadir permisos en `build.rs`, firmar y testear instaladores.
3. La tarea pasa por las 6 puertas: alcance → cableado → `tsc` → `vitest` → revisión → integración (orquestador).
4. Se verifica en Genesis de la Mac (localhost:9002/genesis) que el instalador resultante instala el ayudante correctamente en VM limpia Linux y Windows.
5. Solo entonces se publica en canal estable.

---

## 6. Archivos de referencia en el repo

| Archivo | Descripción |
|---------|-------------|
| `native/src-tauri/linux/postinst` | Instalador post-instalación .deb/.rpm (arreglado en TRM1128A para no fallar si falta binario). |
| `native/src-tauri/linux/prerm` | Desinstalador pre-remoción .deb/.rpm. |
| `native/src-tauri/src/ayudante_windows_logica.rs` | Lógica pura + 23 pruebas unitarias (no declarado en `lib.rs`). |
| `native/src-tauri/src/ayudante_windows.rs` | Comandos Tauri + ejecución PowerShell (no declarado en `lib.rs`). |
| `native/src-tauri/windows/hooks.nsh` | Hooks NSIS para instalar/desinstalar servicio Windows. |
| `native/src-tauri/capabilities/acceso-equipo.json` | Capacidad Tauri que declara los comandos (lista para usar). |
| `src/lib/nativa/__tests__/tauri-conf-empaquetado.test.ts` | Contrato de empaquetado que valida `tauri.conf.json`. |
| `architecture/terminal-entre-neuronas.md` | Contrato de órdenes tipadas y registro encadenado. |
| `architecture/permisos-y-control-del-dispositivo.md` | §4: permisos apagados por defecto, encendido en el aparato. |