# Espejo de Drive sin duplicados (DRV1212A · MGX1212)

## Causa de los duplicados

El espejo de la Maggabox usaba `rclone copy` en **dos sentidos** cada 15 min (pausado el 12-12). Esto generó:

1. **278 copias extra de mismo nombre**: Google Drive permite varios archivos con idéntico nombre en la misma carpeta. Cada ciclo `copy` Maggabox→Drive subía lo que ya existía, creando otro archivo con el mismo nombre.

2. **592 copias numeradas («nombre 26.mp4») idénticas al original (365 MB)**: Cuando `rclone copy` Drive→Maggabox bajaba un archivo que ya existía en local, el SO/fs añadía un sufijo numérico (` 2`, ` 3`, … ` 26`) para no sobrescribir. Al siguiente ciclo, ese «nombre 26.mp4» subía de nuevo a Drive como archivo nuevo, y así sucesivamente.

3. **¿Quién escribe «nombre N.ext» en la capa?** La búsqueda (`grep -r "copy.*capa\|capa.*copy\|drive.*copy\|copy.*drive" scripts/puente/`) apunta a:
   - `scripts/puente/sincronizar_capa_personal.py` (líneas 319-359): `subir_archivos_ligeros` sube a Drive sin comprobar si ya existe un duplicado con sufijo numérico.
   - `scripts/puente/respaldo_datos.py` (línea 130): `rclone copyto` sube respaldos cifrados; al rotar, si falla la verificación de huella, deja huérfanos.
   - `scripts/puente/limpieza_caches.py` (línea 342): `llevar_al_drive` copia y verifica, pero no protege contra nombres colisionados previos.

La raíz: **doble sentido sin deduplicación previa** + **Drive permite nombres duplicados** + **ciclo de 15 min multiplica exponencialmente**.

---

## Diseño del espejo seguro

### Principios

- **Un solo sentido por carpeta** (Maggabox → Drive **o** Drive → Maggabox), nunca los dos.
- Si se necesita bidireccional real: **`rclone bisync` con `--drive-skip-gdocs`** (ignora Docs/Sheets/Slides de Google, solo archivos binarios).
- **Comprobación previa obligatoria**: `rclone dedupe --dry-run` antes de cada ejecución; si detecta duplicados, **parar y avisar** (no continuar).
- **Sin cron**: la dirección lo programa cuando Maggasukha lo apruebe.
- **Verificación de huella** (SHA-256) en cada copia, como en `almacen_maggabox.py`.

### Arquitectura por capas (según `sincronizar_capa_personal.py`)

| Capa | Sentido | Qué sincroniza | Herramienta |
|------|---------|----------------|-------------|
| `produccion-starseed` | Maggabox → Drive | Fichas, `pesados.md`, archivos ligeros (≤25 MB) | `rclone bisync` |
| `contactos-difusion` | Drive → Maggabox | Contactos, listas de difusión | `rclone bisync` |
| `audiovisual-diseno` | Maggabox → Drive | Pesados (índice `pesados.md`), ligeros | `rclone bisync` |
| `general` | Bidireccional | Documentos de trabajo compartidos | `rclone bisync` |

> **Nota**: Cada capa tiene su `drive_id_raiz` y `maggabox_ruta` definidos en `CAPA_POR_DEFECTO` y extensiones BIB1201C.

### Flujo de ejecución segura

```bash
# 1. Pre-chequeo de duplicados (NO toca nada, solo informa)
rclone dedupe --dry-run "gdrive:Pláticas y videos/Producción StarSeed" --drive-skip-gdocs

# 2. Si hay salida → PARAR, avisar al Chat Director, no continuar
# 3. Si limpio → bisync con verificación
rclone bisync "maggabox:capas_privadas/maggasukha/produccion-starseed" \
              "gdrive:Pláticas y videos/Producción StarSeed" \
              --drive-skip-gdocs \
              --conflict-resolve newer \
              --check-access \
              --max-lock 10m \
              --create-empty-src-dirs
```

### Parada de seguridad

- Si `dedupe --dry-run` detecta **cualquier** duplicado → salida ≠ 0 → script aborta con código 2 y mensaje claro.
- Si `bisync` falla (red, cuota, bloqueo) → salida ≠ 0 → script aborta, no borra nada, deja registro en `~/.starseed/espejo-drive.log`.

---

## Archivos del espejo seguro

1. **`scripts/puente/espejo_drive_seguro.sh`** — script principal (zsh, ≤120 líneas).
2. **`scripts/puente/test_espejo_drive_seguro_1212.py`** — pruebas herméticas con rclone simulado (sin red, sin disco real).
3. **`architecture/espejo-drive-1212.md`** — este documento.

---

## Integración futura

Cuando Maggasukha apruebe, la dirección añadirá a la agenda de directores (`scripts/puente/agenda_directores.py`) una entrada `espejo-drive` con ritmo horario y disparo por hechos (`drive_cambios_detectados`), usando este script. **Nunca en cron directo**.