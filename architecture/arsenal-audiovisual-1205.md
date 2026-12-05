# Arsenal audiovisual 1205 · contrato (ARS1205 · 2026-12-05)

> Pedido de Maggasukha (Telegram y chat de dirección, 2026-12-05): instalar 17 repos «en toda MetaGenesis en todos sus medios de producción de diseño … Claude, Hermes, Antigravity, Codex, Astraura, la Protomolécula, los lienzos de creación, la Librería autoactualizable … que se comience a usar todo para los desarrollos en proceso … y se recuerden en toda MetaGenesis».

Registro vivo y único: `scripts/puente/arsenal_audiovisual.py` (CLI `--estado`, `--etapa 08`). Lo leen el director (`director_audiovisual.py` inyecta el bloque del arsenal en INV/VAR/FIN/FIN2 de cada etapa) y el MCP `starseed-director` (herramienta `arsenal_audiovisual`) que usan Antigravity, Codex, Hermes y Claude Code. Ficha de Librería: `config/repos-libreria-1205.json`. Ola del enjambre: `starseed_memory_root/colas-fuente/cola-ars1205.json`.

## 1. Qué hay y dónde corre

| Herramienta | Repo | Nodo | Cómo se usa | Licencia / restricción |
|---|---|---|---|---|
| Lemo-Opuscar | lemomo-ai/lemo-opuscar | Mac | skill `lemo-opuscar` (LIB `~/lemo-opuscar` → arsenal); 99 estilos de cine en código | código MIT; guías CC BY-NC con permiso para películas propias (también comerciales); no redistribuir las guías |
| Manim | ManimCommunity/manim | Mac | `~/.starseed/venvs/estudio/bin/python -m manim` | MIT |
| pixelfx | patch-gg/pixelfx | Mac, Maggabox | skill `pixelfx`; `node tools/render.mjs <cat>/<fx> [--sheet]` | MIT |
| librosa | librosa/librosa | Mac, Maggabox | `scripts/arsenal/ritmo_librosa.py pista --fps 24` → tempo, pulsos, secciones, rejilla de cortes | ISC |
| Video ShotCraft | Vincentwei1021/video-shotcraft | Mac | skill `video-shotcraft` (Remotion, 124 recetas de plano) | Apache-2.0; Remotion: licencia de empresa si aplica; créditos Freesound |
| MCP for Blender | ahujasid/mcp-for-blender | Mac | MCP `blender` en los 4 IDE; Blender → N → MCP → Start (puerto 9876) | GPL-3.0; telemetría apagada |
| React Three Rapier | pmndrs/react-three-rapier | Mac (+ OS por ARS1205D) | `~/.starseed/arsenal/estudio-r3f` | MIT |
| Rough Cut · Free B-Roll · Motion Graphics · Storyboard | matt-j-penny/* | Mac | skills `rough-cut`, `b-roll`, `motion-graphics-catalogo`, `storyboard` | sin licencia declarada: uso interno; Deepgram (rough-cut, storyboard) es de pago; b-roll usa claves gratis |
| Reverse Any Video | heygen-com/hyperframes `skills/reverse-any-video` | Mac | skill (plugin HyperFrames) | función Pro: cuenta HeyGen y créditos, solo con aprobación |
| OpenScreen | getopenscreen/openscreen | Mac | app + MCP `openscreen` (64 herramientas) + skills `openscreen-*` | MIT; necesita permiso de Grabación de pantalla |
| Robust Video Matting | PeterL1n/RobustVideoMatting | Mac, Maggabox | `scripts/arsenal/rvm_matting.py entrada salida --fondo transparente` (ONNX) | GPL-3.0 |
| ACE-Step 1.5 | ACE-Music (ACE-Step, ACE-Step-1.5, acestep.cpp) | Mac (Metal) | `scripts/arsenal/musica_ace.sh "estilo" salida.mp3 60 90 "D major"` | MIT |
| MMAudio | hkchengrex/MMAudio | pendiente de nodo | SFX sincronizados al vídeo | pesos CC BY-NC: solo previz no comercial |
| Gaze Correction | WangWilly/gaze-correction | ninguno | archivado | sin licencia; TF 1.8 + CUDA 9 + Windows: no activable |

Clones canónicos (los 17 + ACE-Step 1.5 + acestep.cpp): Maggabox `~/StarSeed-almacen/arsenal/repos/` con `manifiesto.tsv` (commit y fecha). `arsenal_repos.sh` los actualiza.

## 2. Uso por etapa (PAZ1202 #3 y cualquier proyecto)

- **02–04 storyboard, bocetos v2 y previz**: `storyboard` (cuadros fijos revisables), Lemo-Opuscar (estilo de cine con intención), Manim (diagramas y datos), Blender MCP (escenas con entorno y objetos reales de Poly Haven), Rapier (físicas web), pixelfx (efectos). Siguen valiendo las reglas BOCETOS v2: intención por plano, nada de formas sueltas, ningún nombre de persona en pantalla, verificación visual del director.
- **05 referencias**: `b-roll` (stock libre con licencia anotada), `reverse-any-video` (desglose de un vídeo de referencia, con aprobación).
- **06 assets**: Blender MCP, pixelfx (sprites), RVM (personas recortadas sin pantalla verde).
- **07 Higgsfield**: ShotCraft (recetas de plano para escribir las tomas); Higgsfield sigue con cotización y aprobación toma por toma.
- **08 montaje**: librosa (rejilla de cortes al pulso → OTIO/EDL/HyperFrames), `rough-cut` (A-roll), RVM, ACE-Step (música instrumental), OpenScreen (demos del OS con zoom y cursor); SFX finales por Freesound CC0.
- **09 redes**: ShotCraft, pixelfx, OpenScreen, Lemo-Opuscar (cápsulas con estilo), librosa para cortes al ritmo.
- **#14 identidad gráfica**: Lemo-Opuscar, pixelfx, Manim, Blender MCP, Rapier.

## 3. StarSeed OS (enjambre, cola ARS1205)

A) Librería autoactualizable (`repos-1205.ts`, siembra, `/api/library/actualizaciones`). B) Protomolécula y lienzos (`puente-herramientas-creativas.ts`, catálogo de la Protomolécula). C) Astraura (`habilidades/estudio-audiovisual.ts`). D) Rapier en los lienzos 3D (carga diferida, apagado por defecto). E) Revisión de los lienzos de creación y del lienzo que no se usa (solo documento; el rediseño, cuando Maggasukha lo pida).

## 4. Reglas

1. Nada producido con el arsenal entra en carpetas (Drive, Maggabox, Biblioteca) sin verificación visual de un director principal (puerta del 02-12).
2. Ningún nombre de persona en pantalla.
3. Créditos de pago (Higgsfield, HeyGen/Reverse, Deepgram) solo con aprobación de Maggasukha, con cotización.
4. Licencias: respetar NC (MMAudio, guías de Lemo) y GPL (Blender MCP, RVM: herramientas, no se enlazan en el código del OS).
5. Recursos de la malla: modelos pesados solo donde caben (Mac M1 8 GB, Maggabox 3 GB sin GPU, A1 11 GB CPU); lo que no cabe espera nodo o pide GPU con aprobación.
