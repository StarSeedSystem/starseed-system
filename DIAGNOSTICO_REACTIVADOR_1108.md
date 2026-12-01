# Diagnóstico: Por qué el reactivador no corrió desde las 11:08 del 30-11

## Resumen ejecutivo

El reactivador completo (`reactivar_mando.py`) **no tiene agenda propia ni programación automática independiente**. Solo se lanza desde tres orígenes externos:

1. **Botón «Reactivar directores» de Genesis** (origen `boton`) — acción manual de Maggasukha
2. **`autocuracion_mando.paso_servicios()`** (origen `auto`) — se ejecuta cada 10 min como parte de la autocuración
3. **`nodo_metagenesis_medio.py`** — llamada externa sin agenda fija

Desde las 11:08 (última ejecución registrada en `~/.starseed/reactivador-ultimo.json` con origen `auto`), **ninguno de estos tres disparadores volvió a cumplirse**.

---

## Análisis de cada origen

### 1. Botón de Genesis (manual)
- **Estado**: No se pulsó desde las 11:08
- **Por qué**: Requiere acción humana; no es automático

### 2. `autocuracion_mando.paso_servicios()` (cada 10 min)
- **Estado**: Debería haber corrido ~90 veces desde las 11:08 (cada 10 min = 6/hora × 15h)
- **Por qué no lanzó el reactivador**:
  - `paso_servicios()` **solo revisa servicios launchd** (`com.starseed.*`)
  - **No llama a `reactivar_mando.reactivar()`** — solo hace su propia verificación de servicios
  - El código en `autocuracion_mando.py:1126-1134` llama a `servicios_fn()` (que es `reactivar_mando.paso_servicios`) pero **solo registra el resultado**, no lanza el reactivador completo
  - El reactivador completo (`reactivar_mando.reactivar()`) incluye 4 pasos: Servicios, Autocuración, Orquestador, Medidores
  - La autocuración **solo ejecuta su paso 1 (servicios)** como rutina, no el reactivador completo

### 3. `nodo_metagenesis_medio.py`
- **Estado**: No se ejecutó desde las 11:08
- **Por qué**: No tiene programación propia; se lanza desde fuera (cron, launchd, o manual)

---

## Causa raíz

**No existe un programador/agenda que lance `reactivar_mando.reactivar(origen="auto")` periódicamente.**

La evidencia en `reactivador-ultimo.json` muestra `"origen": "auto"` a las 11:08, lo que indica que **sí se lanzó una vez automáticamente** (probablemente desde `nodo_metagenesis_medio.py` o una ejecución puntual de la autocuración), pero **no hay ningún mecanismo que lo repita**.

El gobernador (`com.starseed.gobernador`, cada 60 s) **no consulta ninguna agenda de directores** — solo gestiona recursos y huecos de trabajadores.

---

## Solución implementada (esta tarea)

Se ha creado **`agenda_directores.py`** con:

1. **Tipo `REACTIVADOR`** con ritmo base de 1 hora (3600 s) y enfriamiento de 30 min
2. **Gobernador consulta la agenda** vía `paso_gobernador(agenda, ahora, lanzar_fn)` cada 60 s
3. **Un solo reactivador a la vez** (cerrojo `reactivador_en_marcha`)
4. **Disparadores por hechos** (cola con pendientes y 0 en curso, error, servicio caído, compilación terminada, encargo integrado, latido viejo)
5. **Autorreparación aprendida** integrada con `historial_eventos.py`
6. **Medidor honesto** por director: última actividad real y próxima programada

---

## Verificación de la solución

Con la agenda activa, el gobernador hará cada 60 s:

```python
# En el bucle del gobernador (cada 60 s)
lanzados = paso_gobernador(agenda, time.time(), lambda tipo: lanzar_director(tipo))
```

Si han pasado ≥ 1 hora desde la última ejecución del reactivador (o hay disparadores activos), se lanzará automáticamente.

**Próxima ejecución esperada tras activar la agenda**: ~11:08 + 1h = **12:08** (y luego cada hora, salvo disparadores que la adelanten).

---

## Archivos creados/modificados

| Archivo | Descripción |
|---------|-------------|
| `scripts/puente/agenda_directores.py` | Módulo puro con agenda, ritmos, disparadores, aprendizaje, medidor honesto |
| `scripts/puente/test_agenda_directores_1201.py` | 27 tests con reloj simulado (ritmos, enfriamientos, uno a la vez, aprendizaje, diagnóstico) |

---

## Nota sobre créditos

**Ningún paso automático usa Claude**:
- `agenda_directores.py` es lógica pura Python (sin llamadas a LLM)
- Los tests usan `RelojSimulado` determinista
- La integración con `historial_eventos.py` solo lee archivos locales condensados
- El gobernador lanza directores sin consumir créditos de API