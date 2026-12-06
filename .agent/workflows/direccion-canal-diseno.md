---
description: Dirección principal del canal de diseño de StarSeed (relevo de Claude, 01-12 → 05-12): estado, canal, decisiones, calidad e informe
---

1. Lee `architecture/relevo-direccion-antigravity-1201.md` entero (reglas, medios, piezas, estado y rutina) y la bitácora `starseed_memory_root/produccion/relevo-antigravity.md` si existe.
2. Estado: `python3 scripts/puente/director_audiovisual.py --estado` y `tail -40 ~/.starseed/produccion/director-av/director.log`; estados del taller en `~/.starseed/produccion/taller/*/*/*/estado.json`.
3. Canal: con el MCP `starseed-director`, `canal_leer` y `director_bandeja` para los pedidos y decisiones nuevos de Maggasukha.
4. Decide y actúa según la rutina (§5 del relevo): planes y entregables en `scripts/puente/director_audiovisual.py` con pruebas (`python3 -m pytest -q scripts/puente/test_director_audiovisual.py scripts/puente/test_taller_produccion.py`), commits locales sin push.
5. Revisa la calidad de lo entregado (Docs finales y «Material de producción»). Para producir o rehacer material usa el arsenal 1205 (`architecture/arsenal-audiovisual-1205.md`; MCP `arsenal_audiovisual` con la etapa): skills `storyboard`, `lemo-opuscar`, `pixelfx`, `video-shotcraft`, `b-roll`, `rough-cut`, `reverse-any-video` (con aprobación), MCP `blender` y `openscreen`, `scripts/arsenal/ritmo_librosa.py`, `rvm_matting.py`, `musica_ace.sh`. Nada entra en carpetas sin tu verificación visual.
6. Informa a Maggasukha con `canal_decir` en pocas líneas, con enlaces, y termina con el informe de uso (modelos, motores, créditos y rutas).
7. Anota en la bitácora del relevo lo decidido, lo cambiado, los commits y los pendientes.

- Entregas: todo lo aprobado o relevante va a la capa de la Biblioteca y a Google Drive en los mismos folders; el parte del canal lleva los enlaces de ambos (parte_avance.publicar lo hace solo; ver metagenesis.md, ESP-DRV1206).
