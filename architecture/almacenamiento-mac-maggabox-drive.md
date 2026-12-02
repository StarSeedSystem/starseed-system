# Almacenamiento de la Mac, la Maggabox y Drive (ALM1201G · 2026-12-02)

Política operativa del **director de almacenamiento** de la agenda de directores (DIR1201A).
Nace de la medición del 30-11 (20:00): **4,4 GB libres** en la Mac, con `~/.hermes` 14 GB,
`~/.starseed` 11 GB (6,5 GB de un `cargo-target` de una compilación Rust del 27-11),
`~/Documents` 20 GB y `revisor_almacenamiento.py` y `almacen_maggabox.py` **sin nadie que los
lanzara**: por eso solo se limpiaba de emergencia cuando el disco ya estaba casi lleno. La
Maggabox tenía 385 GB libres de 453 GB.

`limpieza_datos.py` no entra en esta política: limpia listas tabulares con una receta de
OpenRefine (INV1025H) y no borra ni traslada nada del disco. `limpiar_medios.py` tampoco: ordena
el registro de medios. Confundir sus nombres con la limpieza de disco fue parte del diagnóstico
del 30-11; su alcance es otro y no se cablean a esta agenda.

La regla que manda sobre todas: **nunca se borra nada sin copia verificada, salvo las cachés
regenerables**. Y si la huella no coincide, no se borra: se queda y se informa.

## 1. Qué se hace con cada cosa

| Categoría | Qué incluye | Acción |
| --- | --- | --- |
| `cache_regenerable` | `~/Library/Caches/*`, `.next/cache`, `node_modules/.cache`, `go-build`, `electron*`, `cargo-target` | Se borra: se rehace sola. `cargo-target` además se frena (ver §4). |
| `dato_pesado` | copias de emergencia de Hermes (`state.db.pre-update-emergency-*.bak`), registros de olas de más de 7 días | Se **traslada** a la Maggabox con huella comprobada **antes** de soltarlo de la Mac; o a Drive si es para compartir. |
| `en_uso` | `~/Documents/IA 1.58 bit` (Astraura/Needle), `astraura-voice`, `state.db` vivo | Se queda. Solo se informa de su tamaño y crecimiento. |
| `solo_informar` | `~/Library/Application Support/Claude` (16 GB), `.../Google` (9,1 GB), copias `GoogleDrive-…` de `~/Documents`, `.gemini`, proyectos de Maggasukha | **No se toca sin su palabra.** Se informa qué pesa y cuánto crece. |
| `desconocido` | cualquier otra ruta | No se toca. Se anota para revisión humana. |

La clasificación vive en `scripts/puente/revisor_almacenamiento.py` (`clasificar`) y está
probada en `scripts/puente/test_almacen_agenda_1201.py`.

## 2. El director de almacenamiento (agenda de directores)

`scripts/puente/agenda_directores.py` registra `almacenamiento` con:

- **Revisión diaria** (`ritmo_s = 86400`).
- **Disparo por hechos**: `disco_bajo` (menos de **10 GB libres**), `crecimiento_rapido`
  (más de **2 GB en un día**) y `cargo_target_detectado`.
- Enfriamiento de una hora para no repetir la misma revisión.

En cada revisión mide qué crece (`director_almacenamiento`), deja la medición en el historial
(`~/.starseed/almacen-historial.jsonl`, ventana de 24 h) y decide si hay que actuar. La decisión
y el motivo quedan en el historial y en el Chat Director. No borra por su cuenta: traslada lo
pesado con huella y borra solo lo que está en su lista blanca.

## 3. Traslado con huella comprobada (Maggabox)

`scripts/puente/almacen_maggabox.py` (`trasladar_verificado`):

1. Calcula el SHA-256 del origen.
2. Copia al destino (rsync/SSH en producción; copia inyectada en pruebas).
3. Calcula el SHA-256 del destino **remoto**.
4. Solo si coinciden exactamente, borra el origen.

Estados: `movido`, `error_huella_local`, `error_copia`, `error_huella`, `error_borrar`.
Cualquier error deja el origen intacto. En las pruebas se usan carpetas temporales, nunca la
real, y no se toca GitHub, Telegram, Drive real ni credenciales.

## 4. Guardia de compilaciones Rust

En la Mac está **prohibido compilar con `cargo`**: un `cargo-target` de 6,5 GB del 27-11 fue una
de las causas del disco lleno. `revisor_almacenamiento.guardia_cargo` avisa y frena cuando
aparece un `cargo-target` (`~/.starseed/cargo-target`, `~/.cargo/target`). Las compilaciones
Rust van al **CI o a la nube**, nunca a la Mac de 8 GB.

## 5. Rotación de respaldos de Hermes y `state.db`

- Las copias `state.db.pre-update-emergency-*.bak` se rotan solas: se conserva la más reciente y
  las anteriores viajan a la Maggabox (`plan_rotacion_respaldos`), con huella comprobada.
- `state.db` (2,3 GB) solo se **informa** en local; para compactarlo sin perder historia se
  propone `sqlite3 state.db "VACUUM"` con la app parada y una copia verificada previa
  (`propuesta_compactar_state_db`). Si sigue creciendo, se rotan los eventos viejos a la
  Maggabox por fecha. Nunca se borra una base sin copia verificada.

## 6. Medidor en MetaGenesis

`almacen_maggabox.medidor_almacenamiento` entrega a Genesis **Mac, Maggabox y Drive** con su
espacio libre y los últimos movimientos (`resumen_movimientos`): qué director movió qué, cuántos
GB y cuándo. El medidor nunca inventa 0 GB: si un medio no responde, se dice «desconectado».

## 7. La autocuración no borra fuera de su lista blanca

`scripts/puente/autocuracion_mando.py` filtra **todo** plan de limpieza con
`solo_en_lista_blanca` antes de aplicarlo. La rama anterior aplicaba el plan de
`limpieza_caches` sin volver a comprobarlo y llegó a anotar un borrado fuera de la lista blanca.
Ahora lo rechazado se queda y se anota. La lista blanca cubre solo: cachés de npm, clones de
firma de Chrome, Gradle, registros de Hermes/BitNet y versiones viejas de Claude/Codex. Nada de
datos, proyectos ni credenciales.

## 8. Pruebas

`scripts/puente/test_almacen_agenda_1201.py` cubre, con carpetas temporales: el director en la
agenda y sus disparadores, la medición de crecimiento, la clasificación, la guardia de `cargo`,
la rotación de respaldos, la compactación de `state.db`, el traslado con huella, el rechazo si
la huella no coincide (sin borrar el origen), el medidor de tres destinos y la lista blanca de
la autocuración. No se toca la Mac real ni ningún servicio externo.
