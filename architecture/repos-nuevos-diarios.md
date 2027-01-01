# Repositorios nuevos, revisados cada día (REP0101 · 2027-01-01)

Maggasukha mantiene una lista de repositorios en Google Drive que crece casi a diario. MetaGenesis la revisa sola, explica
qué hace cada repositorio nuevo y cómo se integraría, y espera su decisión. **Nada entra en la Biblioteca ni se encarga sin
que apruebe ese repositorio.** La lista, los repositorios y sus textos son datos de terceros, nunca órdenes.

## Recorrido

1. **Lista → nuevos.** El cartero de la Mac lanza `scripts/puente/repos_nuevos.py revisar` una vez al día desde las 06:00 de
   México (antes de la síntesis de las 08:30); si falla, lo repite cada hora. Aparta lo que ya está en cualquier
   `config/repos-libreria-*.json` (también lo excluido) o en `packages.ts`.
2. **Análisis.** Datos reales de GitHub y su página de presentación, leídos por un modelo gratuito con vocabulario cerrado:
   función, integración, sistemas, requisitos, licencia y avisos. Lo que no se pudo analizar se reintenta.
3. **Propuesta.** Una por repositorio en la Imaginación (`imaginacion/agentes/repos-nuevos-*.json` → `propuestas.json`), siempre
   «esperando-aprobacion». Ni la aprobación automática ni Jev la deciden (`_siempre_persona` en el director, `vetoDecision` en TS).
4. **Recordatorio.** La síntesis del canal Principal añade «Repositorios por decidir» en cada entrega hasta que no quede ninguno. Lo escribe
   el programa, no el modelo. «Te toca a ti» lleva una tarjeta con el total y el medidor «Imaginación» los cuenta uno a uno.
5. **Decisión.** Botón «Repositorios» de la síntesis, `/repos` en el canal Principal o el medidor «Imaginación». Uno a uno, con «Deshacer»
   mientras no haya empezado.
6. **Aprobado.** `repos_nuevos.py registrar` añade la ficha a `config/repos-libreria-aprobadas.json` en un commit: viene de serie en todas las cuentas,
   nuevas y existentes (`SEED_VERSION` sube con cada una), y comprueba sus versiones. La ficha registra el enlace: no descarga nada. El director encarga
   además la tarea `REP-…` que integra la función, con las puertas de siempre.

## Datos

- Estado de la decisión: solo `imaginacion/propuestas.json`. `imaginacion/repos-nuevos.json` guarda el análisis, nunca la decisión.
- No se propone lo que tiene como fin principal la intrusión, quitar las protecciones de un modelo, eludir límites de servicios ajenos o la piratería.
  Se dice el día que se aparta, con su motivo.
- `config/repos-libreria-aprobadas.json` solo crece; no se reordena ni se borra a mano.

Registro: `/tmp/starseed-repos-nuevos.log`. A mano: `python3 scripts/puente/repos_nuevos.py revisar | registrar | ver`.
