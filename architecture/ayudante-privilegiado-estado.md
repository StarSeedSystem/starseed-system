# Estado del Ayudante Privilegiado (TRM1128A)

## Resumen

El **Ayudante Privilegiado** es un binario nativo que ejecuta órdenes tipadas con privilegios de administrador. En Windows se instala como servicio con UAC; en Linux se instala como recurso empaquetado con sudoers limitado. El objetivo es permitir a la aplicación StarSeed OS realizar tareas de sistema sin dar acceso admin completo al usuario.

## Qué existe

### 1. Fuentes de código

- **`native/src-tauri/src/ayudante_windows_logica.rs`**: Lógica pura para validar y ejecutar órdenes tipadas. NO depende de Tauri ni E/S del sistema.
- **`native/src-tauri/src/ayudante_windows.rs`**: Capa de interop con Tauri (registro de comandos, permisos, registro).
- **`native/src-tauri/src/ayudante_macos.rs`**: Ayudante macOS (SMAppService).
- **`native/src-tauri/src/ayudante_macos_logica.rs`**: Lógica pura para macOS.
- **`native/src-tauri/windows/hooks.nsh`**: Hooks NSIS para instalar/desinstalar el servicio Windows.
- **`native/src-tauri/linux/postinst`**: Script postinstalación para Linux (dpkg/rpm).
- **`linux/prerm`**: Script pre-removal para desinstalar el ayudante en Linux.
- **`native/src-tauri/src/lib.rs`**: Registro condicional del ayudante (solo Windows/macOS, con `#[cfg(target_os = "...")]`).

### 2. Órdenes tipadas

```
almacenes estado        – Listar discos y volúmenes (Smart, health)
almacenes salud         – SMART de un disco por serie
almacenes formatear     – Formatear (solo series autorizadas)
almacenes montar        – Asignar letra de unidad
almacenes desmontar     – Quitar letra de unidad
almacenes verificar     – chkdsk / Repair-Volume
servicios lista         – Listar servicios StarSeed*
servicios estado *      – Estado de un servicio
servicios iniciar *     – Iniciar servicio
servicios parar *       – Parar servicio
servicios reiniciar *   – Reiniciar servicio
actualizar estado       – Estado del actualizador (placeholder)
actualizar buscar       – Buscar actualizaciones
actualizar aplicar      – Aplicar actualización
registros leer *        – Leer logs del sistema
reiniciar app           – Reiniciar StarSeed OS
modo-completo activar … – Activar/desactivar modo completo
estado                  – Estado del ayudante
```

### 3. Seguridad implementada

**Windows:**
- Regla sudoers limitada en `postinst` (líneas 102-127): solo órdenes específicas, sin ALL ni shell libre.
- UAC mediante instalación perMachine con NSIS (`installMode: "perMachine"` en `tauri.conf.json`).
- Servicio con recuperación automática (`sc.exe failure` con reinicio cada 60s).

**Linux:**
- Regla sudoers en `/etc/sudoers.d/starseed-ayudante`.
- Grupo `starseed`, usuario añadido con `usermod -a -G starseed $USER`.
- Archivo de series autorizadas: `/etc/starseed/almacenes-autorizados.json`.

## Qué falta

### 1. Compilación del binario

**Windows:**
- ❌ **Falta el ejecutable `ayudante.exe`**. El NSIS installer apunta a `$INSTDIR\ayudante.exe` y `hooks.nsh` lo espera, pero no existe en `resources/`.
- ❌ **Falta un archivo `main.rs` dedicado** para compilar como binario independiente. Necesitaría un `Cargo.toml` de binario o un target en `src-tauri/Cargo.toml`.
- ❌ **Falta integrar `ayudante_windows.rs` como binario ejecutable independiente** (no como parte de la app Tauri).
- ❌ **Falta añadir iconos NSIS**: `icons/nsis-header.bmp` inexistente.

**Linux:**
- ❌ **Falta el binario `starseed-ayudante`** empaquetado en `/usr/lib/starseed-os/resources/starseed-ayudante`.
- ❌ El script `postinst` debe copiar el binario de `AYUDANTE_ORIGEN` a `AYUDANTE_DESTINO`.

### 2. Permisos en build.rs

- ❌ **Faltan permisos `allow-ayudante-*`** en `build.rs` para el ayudante Windows.
- ❌ **Falta crear la capability JSON** para los comandos del ayudante (`ayudante_estado`, `ayudante_ejecutar`, etc.).
- ❌ El `tauri.conf.json` NO debe modificarse para las reglas; la capability debe verse en `capabilities/ayudante.json` (nuevo archivo).

### 3. Claves correctas en tauri.conf.json

**Windows (actual):**
- `bundle.windows.nsis.installerHooks` apunta a `windows/hooks.nsh` (✅ existe).
- Falta `bundle.windows.nsis.headerImage` (❌ `icons/nsis-header.bmp` no existe).
- Falta `bundle.windows.nsis.sidebarImage`.

**Linux (actual):**
- `bundle.linux.deb.postInstallScript` → **`postInstallScript`** (camelCase, ✅ correcto en el archivo actual).
- ✅ El script ahora avisa y sale con `0` si el binario no está (corrregido en TRM1128A).

### 4. Firma del servicio

- Windows: el servicio necesita certificado de firma para evitar SmartScreen.
- Linux: el binario necesita firma GPG para verificación de integridad (plano).

## Riesgos de seguridad

### Windows

| Riesgo | Gravedad | Mitigación |
|--------|----------|------------|
| UAC denegado | Medio | El instalador debe explicar por qué se eleva |
| Servicio malicioso | Alto | Sólo órdenes tipadas en sudoers; sin shell libre |
| DLL hijacking | Medio | Usar rutas absolutas en el binario |
| Actualización sin firma | Alto | Requiere firma Authenticode |

### Linux

| Riesgo | Gravedad | Mitigación |
|--------|----------|------------|
| Sudoers mal configurado | Alto | Validar con `visudo -c` en postinst |
| Serie de disco no verificada | Medio | Lista blanca en `almacenes-autorizados.json` |
| Binario no firmado | Medio | Hash SHA256 verificable por el usuario |

## Comprobaciones antes de empaquetar

### Windows

1. [ ] `ayudante.exe` compilado y firmado está en `resources/ayudante.exe`.
2. [ ] `icons/nsis-header.bmp` existe (140x60px recomendado).
3. [ ] `icons/nsis-sidebar.bmp` existe (150x60px).
4. [ ] `capability/ayudante.json` creado con permisos:
   - `allow-ayudante-estado`
   - `allow-ayudante-ejecutar`
   - `allow-ayudante-instalar` (solo escritorio)
   - `allow-ayudante-desinstalar` (solo escritorio)
5. [ ] `tsc` pasa: `bash scripts/enjambre/tsc-turno.sh`
6. [ ] Tests pasan: `npx vitest run src/lib/nativa/__tests__`
7. [ ] `cargo check` sin errores
8. [ ] Instalador `.msi` o `.exe` funciona en una máquina limpia.
9. [ ] El usuario puede revocar el permiso desde Configuración → Aplicaciones → StarSeed OS.

### Linux

1. [ ] `postinst` es idempotente (se puede ejecutar varias veces).
2. [ ] `sh -n native/src-tauri/linux/postinst` no da errores de sintaxis.
3. [ ] Si el binario no está, el script avisa y sale con `0` (NO falla la instalación).
4. [ ] `visudo -c` pasa con la regla sudoers.
5. [ ] El grupo `starseed` se crea si no existe.
6. [ ] El archivo `almacenes-autorizados.json` se crea vacío.

## Estado actual de los tests

### Pruebas de `tauri-conf-empaquetado.test.ts`

✅ La clave `postInstallScript` existe en `tauri.conf.json` (camelCase, línea 62).
✅ La clave `preInstallScript` existe.
❓ El `hooks.nsh` apunta a `$INSTDIR\ayudante.exe` que no existe en `resources/`.

### Pruebas de `ayudante_windows_logica.rs`

✅ Todas las pruebas unitarias pasan sin necesidad de declarar el módulo en `lib.rs`.
✅ El módulo tiene pruebas incluidas con `#[cfg(test)]`.

## Cómo reativar (requiere aprobación de Maggasukha)

Para reactivar el ayudante privilegiado en un nuevo instalador:

1. **Obtener visto bueno** de Maggasukha vía `starseed-puente decir` con `--tipo aviso`.
2. **Crear el binario ejecutable** (`ayudante.exe`):
   - Crear `native/src-tauri/src/bin/ayudante.rs` como punto de entrada.
   - Añadir `[bin] ayudante = { path = "src/bin/ayudante.rs" }` en `Cargo.toml`.
   - Compilar con `cargo build --bin ayudante --target x86_64-pc-windows-msvc`.
   - Fijar nombre como `ayudante.exe` en `resources/ayudante.exe`.
3. **Crear iconos NSIS**:
   - `native/icons/nsis-header.bmp` (140x60px)
   - `native/icons/nsis-sidebar.bmp` (150x60px)
4. **Crear capability**:
   - Crear `native/src-tauri/capabilities/ayudante.json`
5. **Añadir permisos en build.rs**:
   - Agregar `"ayudante_estado"`, `"ayudante_ejecutar"` a `COMANDOS_APP`
6. **Firmar el binario** (Windows) o generar firma GPG (Linux).
7. **Ejecutar pruebas** completas.
8. **Crear nuevo release** en GitHub con el instalador actualizado.

---

**Nota:** Volver a activar el ayudante privilegado requiere el **visto bueno expreso de Maggasukha**. Cualquier otra persona debe usar el canal oficial de MetaGenesis (`@StarSeed_Design_bot`) o dejar el encargo en la carpeta de Drive «Encargos para MetaGenesis».