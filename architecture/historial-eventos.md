# Historial resumido de la bitácora de eventos (HIS1129 · 29-11-2026)

**Decisión de Maggasukha (29-11):** la bitácora de la nube se limpia sola, pero antes la Mac guarda una copia; la
copia va reducida —sin perder lo importante y sin almacenar basura— y vive en la Maggabox como una **capa privada de
MetaGenesis**, para usarla cuando haga falta: aprender, mejorar y no repetir los mismos errores. Si un día se acumula
basura, se reduce o se elimina lo que no se use. MetaGenesis tiene que saberlo para sus tareas autónomas.

## Por qué

- La tabla `public.relevo_eventos` de Supabase es la bitácora donde el enjambre, los nodos de MetaGenesis y los
  aparatos anotan latidos, fotos de estado, órdenes, decisiones, avisos y fallos. No guarda datos de personas.
- El plan gratuito da **500 MB** para toda la base. El 29-11 llegó a **692 MB**; 660 eran esta tabla.
- **Medido** ese día sobre 99.497 filas (4,8 GB de texto): el **96 %** eran latidos del enjambre que repetían cada
  10 minutos una foto de estado de hasta 930 KB (su lista `medios`: 2.388 medios, 2.336 de ellos muertos hace más
  de una semana). Los fallos, avisos, decisiones, commits y órdenes —lo que sirve para aprender— no llegaban al 1 %.

## Qué hace `scripts/puente/historial_eventos.py`

1. **Lee** de la nube las filas con más de **7 días** (`RETENER_DIAS`). Los `datos` de más de 20 KB llegan ya
   recortados desde la propia base (no se bajan cientos de MB cada noche).
2. **Condensa** (reglas versión `REGLAS`):
   - Todo lo que **no** es telemetría se conserva **entero**. Un campo de más de 2.000 caracteres se corta y deja
     dicho cuánto medía y su huella.
   - De la telemetría (`latido`, `mg_latido`, `mg_foto`, `mg_colas`, `tunel`: estado que se repite) queda **una
     muestra por hora y emisor** —la última— y, por día y emisor, las cifras: cuántas, cuánto pesaban, primera,
     última y el **mayor hueco** entre dos (las caídas).
3. **Guarda** una parte comprimida en la Mac (`~/.starseed/historial-eventos/partes/`), la **relee** para
   comprobarla y la apunta en `indice.json` con su huella.
4. **Sube** la parte a la Maggabox (`~/StarSeed-almacen/capas/privadas/historial-eventos/`) y comprueba allí la
   misma huella.
5. **Solo entonces quita** de la nube lo ya copiado (`id` ≤ el último archivado) y con más de 7 días según el reloj
   de la base. Nunca sin copia verificada. Si la Maggabox no contesta, guarda aquí y **no quita nada**; solo si la
   base pasa de 400 MB lo hace con la copia de la Mac y deja la subida pendiente.
6. **Rehace** `lecciones/AAAA-MM.md`: fallos agrupados por causa (el mismo fallo con otro número, otra rama u otro
   commit cuenta como la misma causa), caídas de nodos y volumen por tipo.

## Cuándo corre

El vigía de consumo (`vigia_consumo.py`, lo lanza el director de orquestación) mira una vez al día el tamaño de la
base. Si hay eventos de más de 7 días llama a `archivar_bus()`, que lanza `historial_eventos.py pasada` sin
esperarla. Una pasada real al día como mucho; si una se corta, no se relanza hasta 6 h después.

## Cómo lo usan directores y agentes

    python3 scripts/puente/historial_eventos.py estado
    python3 scripts/puente/historial_eventos.py lecciones --mes 2026-11
    python3 scripts/puente/historial_eventos.py buscar --tipo fallo --texto "tsc" --desde 2026-10-01

- Antes de repetir una tarea que ya falló, o de diseñar una ola sobre algo que se estancó, se mira `lecciones` y
  `buscar`. El historial está en la Mac y en la Maggabox (regla del almacén: nunca es el único medio).
- **Podar:** si se acumula basura, se sube el listón de las reglas (por ejemplo, una muestra de telemetría cada 6 h
  en vez de cada hora) y se rehacen las partes, o se retiran las partes más viejas. Retirar partes del historial
  pide la palabra de Maggasukha.

## Lo que NO se hace

- La migración `20261129120000_limpiar_relevo_eventos.sql` (limpieza nocturna a los 3 días, **sin copia**) quedó
  **descartada**: está en `supabase/migraciones-descartadas/` y no debe aplicarse.
- `crudo/` en la Maggabox guarda la copia completa del 29-11 (313 MB). Es candidata a retirarse: su contenido útil
  ya está en el historial. Se retira cuando Maggasukha lo diga.

## Pendiente en el origen (tarea del enjambre)

El latido del enjambre sigue mandando la lista entera de medios (927 KB por latido, unos 110 MB de texto al día). El
historial lo absorbe, pero la causa está en `scripts/enjambre/starseed-enjambre.py` (`foto_enjambre` manda
`normalizar_medios(...)` completo, vivos y muertos) y en `olas/medios.json`, que nunca se poda.

Pruebas: `scripts/puente/test_historial_eventos.py` y `scripts/puente/test_vigia_consumo.py`.
