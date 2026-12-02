# Diagnóstico: ¿Por qué el reactivador no ha vuelto a correr desde las 11:08?

## Resumen
El reactivador completo (`reactivador_completo`) tiene un ritmo configurado de **30 minutos** (`REACTIVADOR_COMPLETO_INTERVALO_S = 30 * 60`), pero **no existe ningún proceso automático que lo dispare cada 30 minutos**. El reactivador solo se lanza cuando:

1. **Botón de Genesis** (manual): `scripts/puente/reactivar_mando.py` vía HTTP
2. **Autocuración** (`autocuracion_mando.py`): en su paso `paso_servicios` → pero la autocuración se ejecuta desde el vigilante/enjambre, no tiene su propio reloj
3. **Nodo MetaGénesis** (`nodo_metagenesis_medio.py`): proceso externo, no supervisado

## Causa raíz
El **gobernador de recursos** (`gobernador-recursos.py`, launchd `com.starseed.gobernador` cada 60 s) **solo mide recursos** (RAM, swap, idle) y escribe `gobernador.json`. **No ejecuta la autocuración ni consulta la agenda de directores**.

La función `_consultar_agenda_y_disparar()` en `autocuracion_mando.py` **sí consulta la agenda y dispararía el `reactivador_completo`** si pasaran 30 min desde el último, pero **esta función solo se llama desde `revisar()` de la autocuración**, y la autocuración no tiene un disparador periódico propio.

## Flujo actual (roto)
```
launchd com.starseed.gobernador (cada 60s)
    → gobernador-recursos.py (mide recursos, escribe gobernador.json)
    → NO llama a autocuracion_mando.revisar()
    → NO consulta agenda_directores
    → reactivador_completo NUNCA se dispara por ritmo
```

## Solución requerida
1. **El gobernador debe consultar la agenda** cada 60 s (su ritmo natural) y disparar directores según su ritmo/disparadores
2. **O bien**: crear un launchd propio para la agenda (`com.starseed.agenda-directores` cada 60 s)
3. **O bien**: que `gobernador-recursos.py` importe y llame a `_consultar_agenda_y_disparar()` tras medir recursos

La opción 3 es la más coherente: el gobernador ya corre cada 60 s, tiene el cerrojo de líder de dirección (`lider_direccion.soy_lider()`), y es el lugar natural para "consultar la agenda y lanzar lo que toca".

## Evidencia del código
- `agenda_directores.py:13-15`: "El gobernador (cada 60 s) consulta la agenda y lanza lo que toca"
- `autocuracion_mando.py:878-1032`: `_consultar_agenda_y_disparar()` existe pero solo se llama desde `revisar()`
- `gobernador-recursos.py`: no importa `agenda_directores` ni `autocuracion_mando`
- `reactivar_mando.py:265-344`: `paso_agenda_directores()` solo se ejecuta dentro del reactivador (circular)

## Conclusión
El reactivador no ha corrido desde las 11:08 porque **nadie consulta la agenda periódicamente**. El ritmo de 30 min del `reactivador_completo` existe en la configuración pero no hay código que lo evalúe y lo dispare automáticamente.