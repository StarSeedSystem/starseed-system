# Política de almacenamiento Mac, Maggabox y Drive (DIR1201A)

**Fecha:** 2026-11-30  
**Autor:** Maggasukha  
**Estado:** vigente

## 1. Principios

1. **Caché regenerable** → se borra. Son datos que el sistema puede crear de nuevo sin perder funcionalidad.
2. **Dato pesado no necesario en local** → se traslada a la Maggabox (con huella comprobada) o a Google Drive (si es para compartir). Nunca se borra sin copia verificada.
3. **Datos en uso** → se quedan en la Mac. No se mueven.
4. **Solo se informa a Maggasukha** → datos sensibles de la app de Claude, de Google/Chrome, copias de Drive, proyectos personales. Nunca se toca ni se mueve sin su palabra explícita.

## 2. Categorías de archivos

### 2.1 Cachés regenerables (se borran)

| Ruta | Por qué |
|---|---|
| `~/Library/Caches/go-build`, `electron`, `electron-builder`, `*-updater` | Cachés de herramientas que se regeneran |
| `native/src-tauri/target` | Compilación nativa regenerable |
| `.next-anterior` | Build anterior regenerable |
| `~/.starseed/cargo-target` | **PROHIBIDO en Mac** |
| `~/.hermes/logs/*.log` (mayores a 50 MB) | Registros de logs, recortables |
| `node_modules` de worktrees cerrados | No enlazados, se pueden borrar |
| `~/.gemini/` (cachés) | Cachés de Gemini |

### 2.2 Dato pesado no necesario en local (se traslada)

| Ruta | Destino | Condición de traslado |
|---|---|---|
| Copias de emergencia de Hermes (`state.db.pre-update-emergency-*.bak`) | Maggabox o Drive | Con huella verificada (tamaño + SHA256) |
| `state.db` viejo (fuera de uso) | Maggabox | Solo el más viejo, con rotación automática |
| `~/.hermes/state.db` (si crece > 2 GB) | Maggabox | Copia, verifica, luego compacta |
| `~/Documents/GoogleDrive-…` viejos | Google Drive | Ya está en Drive |
| `starseed_memory_root/.tmp.driveupload` > 24 h | Borrar (temporal) | |

### 2.3 Datos en uso (se quedan)

| Ruta | Por qué |
|---|---|
| `~/Library/Application Support/Claude/*` | App de Claude en uso |
| `~/Library/Application Support/Google/*` | Chrome/Drive en uso |
| `~/.starseed/cargo-target` (si existe) | **ALERTA** |
| `~/.hermes/state.db` (activo) | Base de estado viva |
| `~/.hermes/state.db-wal` | Archivo de escritura |
| `Repo principal` (`starseed-os-main`) | Código fuente |
| `starseed_memory_root/` | Memoria del sistema |
| `~/.local/share/claude/*` | Versiones de Claude en uso |
| `~/.codex/packages/standalone/*` | Versiones de Codex en uso |

### 2.4 Sólo se informa a Maggasukha

| Ruta | Acción | Comentario |
|---|---|---|
| `~/.hermes/state.db` (vivo) | No tocar | Solo informar |
| Copias de Drive en `~/Library/CloudStorage/` | No tocar | Solo informar |
| `~/.local/share/google- chrome/*` | No tocar | Solo informar |
| Proyectos personales en `~/Documents/` | No tocar | Solo informar |

## 3. Lista blanca de Genesis (candidatosRegenerables)

Los siguientes IDs son regenerables y pueden borrarse por el revisor:

```json
[
  "npm-cache",
  "playwright",
  "drivefs-logs",
  "olas-logs",
  "node-cache",
  "next-cache"
]
```

## 4. Traslado a la Maggabox con huella

Para trasladar un archivo pesado a la Maggabox:

1. **Calcular hash y tamaño del origen**
2. **Copiar a Maggabox** (`scripts/puente/almacen_maggabox.py` → `copia_a_maggabox`)
3. **Verificar huella** con `copia_verificada(ruta_origen, ruta_destino, tamano_fn, sha_fn)`
4. **Soltar del origen** solo si la verificación es True
5. **Registrar en el historial**: ruta, GB, destino, timestamp, hash

Si la huella no coincide: NO se borra, se avisa a Maggasukha.

## 5. Rotación de state.db y copias de Hermes

### 5.1 state.db

- **Estado actual:** state.db crece a 2.3 GB (29-11), 2.3 GB backup del 29-11
- **Acción:** 
  1. Mover backup viejo a Maggabox (`hermes/state.db.pre-update-emergency-2026-11-29.bak`)
  2. Proponer compactación de state.db con `sqlite3 .dump | sqlite3 state.db.compacted`
  3. Comparar timestamps: si el compactado es antiguo, reemplazar

### 5.2 Rotación automática

```python
def rotar_copia_hermes(estado):
    """Rota copias de emergencia de Hermes: la más vieja a la Maggabox."""
    copias = glob.glob("~/.hermes/state.db.pre-update-emergency-*.bak")
    if len(copias) >= 2:
        mas_viejo = min(copias, key=os.path.getmtime)
        ruta_destino = maggabox_path(mas_viejo)
        if copia_verificada(mas_viejo, ruta_destino):
            os.remove(mas_viejo)
            return {"accion": "rotado", "ruta": mas_viejo, "destino": ruta_destino}
    return {"accion": "nada"}
```

## 6. Guardia contra cargo-target y compilaciones Rust

### 6.1 Regla

**Nunca compilar con cargo en la Mac.** Las compilaciones van al CI o a la nube.

### 6.2 Detección

```python
def detectar_compilacion_rust(raiz):
    """Devuelve True si hay cargo-target o compilaciones recientes."""
    cargo_target = os.path.join(raiz, "native", "src-tauri", "target")
    if os.path.exists(cargo_target):
        edad = time.time() - os.path.getmtime(cargo_target)
        if edad < 7 * 24 * 3600:  # Menos de 7 días
            return {"cargo_target": cargo_target, "edad_horas": edad / 3600}
    return None
```

### 6.3 Acción

- Avisar a Maggasukha si se detecta
- Detener cualquier proceso que esté compilando
- Proponer reubicación a CI/nube

## 7. Medidor de almacenamiento

El medidor en MetaGenesis (`src/lib/mando/medidores.ts`) muestra:

| Medio | Libre actual | Movido este día | Historial |
|---|---|---|---|
| Mac | 4.4 GB | 0 GB | `historial_mac.json` |
| Maggabox | 385 GB | 0 GB | `historial_maggabox.json` |
| Drive | ~2 TB | 0 GB | `historial_drive.json` |

Cada movimiento queda registrado con:
- Timestamp
- Ruta origen
- Ruta destino
- GB movidos
- Hash verificado

## 8. Ejemplo de flujo de traslado

```
1. Revisor detecta ~/.hermes/state.db.pre-update-emergency-2026-10-20.bak (2.3 GB)
2. Propuesta: {"accion": "trasladar", "ruta": "...", "destino": "maggabox", "gb": 2.3, "hash": "abc123..."}
3. Verificación: SHA256 origen = SHA256 Maggabox ✓
4. Borrado: archivo eliminado de la Mac
5. Registro: historial_maggabox.json actualizado
6. Aviso: "Almacenamiento: trasladé 2.3 GB a Maggabox"
```

## 9. Comandos útiles

```bash
# Ver estado del almacenamiento
starseed-puente estado-almacen

# Forzar limpieza de cachés regenerables
python3 scripts/puente/revisor_almacenamiento_v2.py limpiar --ids npm-cache,playwright

# Proponer traslado a Maggabox
python3 scripts/puente/revisor_almacenamiento_v2.py trasladar --ruta ~/.hermes/state.db... --destino maggabox

# Ver historial de movimientos
cat starseed_memory_root/almacen/historial_maggabox.json
```

## 10. Referencias

- `architecture/maggabit-almacenamiento-vivo.md` - Contrato Maggabit
- `architecture/almacenamiento-distribuido.md` - Almacenamiento distribuido
- `src/lib/mando/almacenamiento.ts` - Lista blanca de Genesis
- `scripts/puente/revisor_almacenamiento.py` - Revisor actual (OBSOLETO)
- `scripts/puente/autocuracion_mando.py` - Autocuración existente