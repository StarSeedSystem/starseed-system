# Política de almacenamiento Mac, Maggabox y Google Drive (ALM1201G · 2026-12-01)

**Fuente de verdad:** esta política es la regla permanente. Los scripts `revisor_almacenamiento.py`,
`almacen_maggabox.py` y `limpieza_datos.py` NO los lanzan nadie (causa encontrada). La autocuración
solo limpia cachés cuando el disco está casi lleno, y una vez anotó «liberados… fuera de la lista blanca
de Genesis: borré /private/var/folders/…/X/com…», es decir, borró sin copia verificada.

## Qué es caché regenerable (se borra)

Los siguientes directorios son **cachés regenerables**: pueden borrarse seguro cuando el espacio lo
necesite, sin copia previa. El borrado debe hacerse SOLO por scripts con lista blanca conocida:

| Patrón | Porqué | Límite de antigüedad |
| --- | --- | --- |
| `~/Library/Caches/go-build` | Caché de compilación Go | Borrar siempre |
| `~/Library/Caches/electron*` | Caché de Electron | Borrar siempre |
| `~/.npm/_cacache` | Caché de npm | Borrar si < 500 MB o bajo presión |
| `~/.gradle/caches` | Caché de Gradle | Borrar si < 6 GB libres y Gradle parado |
| `~/.gradle/wrapper/dists` | Descargas wrapper Gradle | Borrar si parado |
| `~/.gradle/daemon` | Deamones Gradle | Borrar si parado |
| `~/.hermes/state.db` snapshots viejos | Copias de seguridad expiradas | Rotar automáticamente |
| `starseed_memory_root/olas/logs` (más de 7 días) | Registros de olas | Trasladar a Maggabox o borrar |
| `.tmp.driveupload` (más de 24 h) | Uploads temporales de Drive | Borrar siempre |
| `~/.local/share/claude/versions/*` | Versiones antiguas de CLI Claude | Conservar solo la en uso |
| `~/go/build` | Caché Go | Borrar siempre |

## Qué es dato pesado no necesario en local (se traslada)

Estos datos **NO deben borrarse** sin copia verificada en la Maggabox o Google Drive:

| Ruta | Destino | Condición para mover |
| --- | --- | --- |
| `starseed_memory_root/` | Maggabox: `respaldos/mac/starseed_memory_root` | Respaldar con rsync/tar antes de mover |
| `starseed-wt-*` worktrees integrados | Maggabox: `pesados/` | Huella verificada (tamaño + entradas) antes de borrar |
| `.next/cache` | Borrar | Caché regenerable |
| `~` respaldos de emergencia Hermes (`state.db.pre-update-emergency-*.bak`) | Google Drive: `hermes/` | El más viejo (2+), con verificación SHA256 |
| bundles viejos (`repo-*.bundle`) | Maggabox: `respaldos/mac/` | Más de 7, rotar manteniendo 7 más nuevos |

## Qué está en uso (se queda)

| Ruta | Motivo |
| --- | --- |
| `~/.starseed/env` | Variables de entorno, nunca |
| `~/.ssh/*` | Claves SSH, nunca |
| `~/.hermes/*.db` (state.db vivo) | Base de datos en uso |
| `starseed_memory_root/` (recién actualizado) | En uso por el OS |
| `~/Documents/<proyecto activo>` | Proyectos con commits pendientes |
| `~/Downloads/<instalador reciente>` | Instaladores de menos de 1 semana |

## Qué solo se informa a Maggasukha

| Ruta | Tipo | Acción |
| --- | --- | --- |
| `~/.hermes/state.db` (vida) | Base de datos | Informar a Maggasukha, no tocar |
| `~/.local/share/claude/*` | Datos app Claude | Informar, no tocar |
| `~/Library/Application Support/Google` | Datos Chrome/Drive | Informar, no tocar |
| `~/Library/Application Support/Claude` | Datos Claude | Informar, no tocar |

## Lista blanca de Genesis (cachés regenerables)

Los scripts que limpian deben usar esta lista blanca estricta (definida en `autocuracion_mando.py`):

```python
LIMPIABLES = ("npm-cache", "playwright", "drivefs-logs", "olas-logs", "node-cache")
LIMPIABLES_CRITICO = ("next-cache",)  # Solo en disco crítico (< 3 GB libres)
```

**Regla:** NUNCA borrar fuera de esta lista blanca sin copia verificada previa.

## Protocolo de traslado con huella

Para trasladar datos pesados a la Maggabox:

1. **Escanear** ruta con `tamano_fn` y `contar_fn`
2. **rsync** a destino en Maggabox con exclusiones de secretos
3. **Verificar** copia: mismo tamaño (KB) y mismo número de entradas
4. **Borrar** solo si verificado
5. **Registrar** en `starseed_memory_root/nodo/indice-pesados-maggabox.md`

```python
def _mover_a_pesados(origen, destino_base, ssh_fn, seco, ...):
    # 1. rsync remoto
    # 2. Verificar copia
    # 3. Si verificado, borrar origen
```

## Rotación automática de state.db y copias de emergencia

Las copias de emergencia de `~/.hermes/state.db.pre-update-emergency-*.bak` se rotan
automáticamente:

1. El más viejo (más de 2 copias) se traslada a Google Drive con verificación SHA256
2. Solo se borra de la Mac si la copia en Drive verificó correctamente
3. El más reciente y el state.db vivo NUNCA se tocan

## Guardia de cargo-target (compilaciones Rust)

**Regla:** Las compilaciones de Rust (`cargo build`, `cargo-target`) están PROHIBIDAS en la Mac.
El repositorio `cargo-target` (6,5 GB en `~/.starseed/cargo-target`) fue borrado por la dirección.

**Acción de detección:**
- Si aparece un directorio `cargo-target` o `target` en rutas no previstas:
  - Avisar a Maggasukha inmediatamente
  - Detener el proceso de compilación
  - Registrar el incidente

## Medidor de almacenamiento

El director de almacenamiento (DIR1201A) revisa:

- **Diariamente:** medir qué crece, anotar en historial, actuar
- **Disparadores:**
  - Menos de 10 GB libres → activar limpieza
  - Crecimiento > 2 GB en un día → investigar causa

**Archivo de historial:** `starseed_memory_root/almacenamiento/historial.md`

## Agenda de directores (DIR1201A)

La agenda de almacenamiento se dispara cuando:

```json
{
  "ola": "DIR1201A",
  "tareas": [
    {
      "id": "almacen-diario-1201",
      "titulo": "Revisión diaria de almacenamiento",
      "trigger": "menos de 10 GB libres O crecimiento > 2 GB/día",
      "accion": "medir_crecimiento, anotar_historial, limpiar_caché, trasladar_a_maggabox"
    }
  ]
}
```

## Errores encontrados y soluciones

| Error | Causa | Solución |
| --- | --- | --- |
| `revisor_almacenamiento.py` no se llama | Ningún servicio lo ejecuta | El medidor lo llama diariamente |
| `almacen_maggabox.py` no se llama | Ningún script lo invoca | Se integra en el flujo de autocuración |
| `limpieza_datos.py` no se llama | Es para datos tabulares, no almacenamiento | No es su responsabilidad |
| Autocuración borra fuera de lista blanca | Lista blanca incompleta | Actualizar `ruta_permitida()` |
| Copias de emergencia crecen sin rotar | No hay proceso de rotación | Implementar rotación automática |

## URLs de verificación

- Maggabox: `/srv/starseed-almacen/` (SSH: `maggasukha@starseed-nodo-1.local`)
- Google Drive (copia de emergencia): `/Volumes/GoogleDrive/My Drive/StarSeed-respaldos-mac/hermes/`
- Espacio libre Mac: medir con `df -BG /` o `df -k /`