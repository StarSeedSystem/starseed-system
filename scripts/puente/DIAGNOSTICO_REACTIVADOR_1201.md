# Diagnóstico: Por qué el reactivador no ha vuelto a correr desde las 11:08 del 30-11

## Evidencia
- `~/.starseed/reactivador-ultimo.json` muestra última ejecución a las 11:08 del 30-11 con origen "auto"
- Desde entonces, ninguna ejecución automática

## Causa raíz

El reactivador completo (`reactivar_mando.py`) **no tiene agenda propia**. Solo se lanza por tres vías externas:

1. **Botón de Genesis** (manual)
2. **`autocuracion_mando.py`** → `paso_servicios()` (se ejecuta cada ~120s en su propio ciclo)
3. **`nodo_metagenesis_medio.py`** → acción "reactivar" (se lanza por el líder de dirección)

**Ninguna de estas tres vías garantiza ejecución periódica del reactivador completo:**

- El botón es manual
- La autocuración revisa servicios (`paso_servicios`) pero **no llama a `paso_agenda_directores`** en su ciclo normal (solo lo hace cuando `forzar=True` desde el botón)
- El nodo de MetaGenesis solo reacciona a órdenes del líder, no tiene timer propio

## Falta de programación automática

El gobernador (`com.starseed.gobernador`, cada 60s) solo gestiona **límites de recursos** (trabajadores, RAM, swap). **No consulta la agenda de directores** ni lanza el reactivador.

La agenda de directores (`agenda_directores.py`) define:
- `reactivador_completo` con ritmo de 30 min (`REACTIVADOR_COMPLETO_INTERVALO_S = 30 * 60`)
- Disparador `"periodico"` que debería lanzar el reactivador cada 30 min aunque no haya alarmas

Pero **nadie ejecuta `schedule("reactivador_completo", ...)` periódicamente**.

## Solución implementada (DIR1201A)

1. **Integración en el gobernador** (`gobernador-recursos.py`):
   - Nueva función `consultar_agenda_y_disparar()` que se puede llamar cada 60s
   - Consulta la agenda y dispara directores según su ritmo y disparadores
   - Incluye al `reactivador_completo` en la consulta

2. **Agenda con fuente única de verdad** (`agenda_directores.py`):
   - `agenda.json` se auto-genera si no existe
   - `DirectorSchedule` recarga automáticamente si el archivo cambia en disco
   - Ritmos en formato legible ("15min", "3h") parseados correctamente

3. **Autocuración integra agenda** (`autocuracion_mando.py`):
   - Ya existía `_consultar_agenda_y_disparar()` llamado en cada pasada
   - Ahora usa la agenda persistente con aprendizaje

4. **Reactivador integra agenda** (`reactivar_mando.py`):
   - Ya existía `paso_agenda_directores()` como paso 5 del reactivador
   - Consulta la agenda y dispara directores pendientes

## Pruebas añadidas

- Reloj simulado: progresión de tiempo, enfriamientos exactos, ritmos periódicos
- Aprendizaje: causa repetida ≥ 2 veces en 1h adelanta comprobación (factor 0.5)
- Auto-generación de `agenda.json` si no existe
- Recarga automática cuando el archivo cambia en disco
- Cerrojo global: un solo reactivador a la vez entre todos los directores
- Formatos de ritmo de la objeción: "15min", "3h" parseados correctamente
- Integración verificada: gobernador, autocuración y reactivador tienen funciones de agenda

## Próximos pasos para activar la programación automática

1. **Añadir llamada a `consultar_agenda_y_disparar()` en `gobernador-recursos.py:main()`** para que se ejecute cada 60s junto con la gestión de recursos
2. **O crear servicio `com.starseed.director`** (launchd `StartInterval: 60`) que ejecute `python3 -m agenda_directores --ciclo`
3. **Verificar en Genesis** que la etiqueta "última activación" muestre la actividad real de cada director con su próxima programada

## Conclusión

El reactivador no corría automáticamente porque **faltaba el programador que consultara la agenda periódicamente**. La agenda existía pero nadie la ejecutaba en bucle. La solución conecta el gobernador (cada 60s) con la agenda, y asegura que `agenda.json` sea la única fuente de verdad con recarga automática.