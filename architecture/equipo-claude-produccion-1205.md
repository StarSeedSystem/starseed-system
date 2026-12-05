# Equipo Claude de producción audiovisual · contrato (EQC1205 · 2026-12-05)

> Pedido de Maggasukha (05-12 16:36): «Utiliza los modelos de Claude más adecuados para crear agentes directores y de producción especializados en cada área a través de MetaGenesis. Desarrolla ideas, propuestas, sugerencias, guiones, escenas y storyboards; genera renders y vídeos con Higgsfield y otras herramientas; edita cada clip y produce imágenes estáticas impactantes de los resultados finales. Cuida cada detalle y coordina el proceso mediante la dirección multiagente de MetaGenesis … permitiendo modificaciones de sugerencias en el proceso … (por ahora enfocados en el proyecto #03 Una solución para la paz).»

Registro único: `scripts/puente/equipo_claude.py` (`--lista`, `--presupuesto`, `--llamar`, `--verificar`, `--exportar`). Los mismos agentes existen como subagentes de Claude Code en `.claude/agents/` (cualquier sesión de Claude Code del repo puede usarlos por nombre).

## 1. El equipo (16 agentes)

| Nivel | Agente | Modelo | Qué hace |
|---|---|---|---|
| Dirección | `direccion-creativa` | Fable | Propósito, tono, coherencia; veredicto final de etapa; qué se enseña a Maggasukha |
| Dirección | `direccion-guion` | Opus | Estructura, mensaje, ganchos honestos |
| Dirección | `direccion-fotografia-arte` | Opus | Luz, Kelvin, lente, composición, coherencia de lugar; briefs para previz y Higgsfield |
| Dirección | `direccion-montaje-sonido` | Opus | Cadencia orgánica, cortes con motivo, música y mezcla |
| Dirección | `direccion-difusion` | Opus | Estrategia por red y público, piezas derivadas |
| Dirección | `verificacion-visual` | Opus (ve imágenes) | Puerta de calidad: aprueba o rechaza cada fotograma con motivos y correcciones |
| Producción | `guionista`, `storyboard`, `tomas-higgsfield`, `redes-copy` | Sonnet (texto) | Escriben la versión final de su etapa |
| Producción | `previz-blender`, `motion-graphics`, `editor-montaje`, `sonido-musica`, `imagen-fija` | Sonnet (con taller) | Producen archivos en su carpeta de trabajo: Blender, FFmpeg, Manim, librosa… |
| Apoyo | `asistente-produccion` | Haiku | Inventarios, licencias, subtítulos, listas |

Modelo por papel: Fable solo para la dirección creativa general (pocas llamadas, las que deciden); Opus para dirigir, criticar y verificar; Sonnet para producir; Haiku para lo mecánico.

## 2. Cómo se coordina con MetaGenesis

- **Director audiovisual** (`director_audiovisual.py`, motor `claude:<agente>`): en los planes con equipo (todos salvo el masivo PRD1201) Gemini sigue creando las versiones (VAR), la dirección de área de Claude critica lo que escribió otra familia (CRI), el especialista de Claude escribe la versión final (FIN, FIN2) y lo que escribe Claude lo critica otra familia (Gemini, Codex o la flota). Si el presupuesto de Claude se acaba, el paso sigue por Gemini, Codex y la flota: nunca se para.
- **Mesa de previz** (`mesa_previz.py`): dirección de fotografía (brief) → TD de Blender (rehace y renderiza en una copia de trabajo) → verificación visual; hasta 2 vueltas por panel. Deja el resultado EN REVISIÓN; no entrega.
- **Puerta de carpetas** (regla del 02-12): la entrega a Drive, Maggabox y Biblioteca sigue siendo `taller_produccion.py --entregar <director>` tras el visto bueno de la dirección principal; la verificación visual queda registrada en `verificacion-directores/`.
- **Modificaciones en el proceso**: cualquier nota de Maggasukha por el canal entra como «nota de la dirección principal» del panel o la etapa (`notas-direccion-*.json`) y la mesa la aplica en la siguiente vuelta.

## 3. Seguridad y economía

- `claude -p` con `--strict-mcp-config` (sin conectores), ficha de sistema por papel y lista cerrada de herramientas. Texto: sin herramientas. Taller: leer, escribir en su carpeta, Blender, FFmpeg y el Python del estudio; vetados red, git, rm, ssh, `higgsfield` y `open`.
- Higgsfield: los agentes solo preparan y cotizan. Generar es decisión de Maggasukha, toma por toma, con créditos a la vista.
- Presupuesto diario por modelo (`~/.starseed/produccion/equipo-claude/presupuesto.json`; por defecto Fable 8, Opus 36, Sonnet 70, Haiku 160 llamadas) y uso anotado en `uso.jsonl`. Sesiones largas de taller con cerrojo propio para no bloquear al director presidente.
- Sesión: usa el inicio de sesión de claude.ai de la Mac; sin llavero (launchd) prueba el token largo de `~/.starseed/env`.

## 4. Pruebas

`scripts/puente/test_equipo_claude.py` (9 pruebas, sin red): niveles y modelos, ficha con reglas, órdenes cerradas, presupuesto, rutas del director, salida del trabajador, mesa de previz con veredicto.
