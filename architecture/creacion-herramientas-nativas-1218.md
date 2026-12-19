# Análisis de herramientas nativas para el Centro de Creación · 1218c

**Fecha:** 2026-12-19  
**Fuente:** `src/lib/protomolecula/catalogo-herramientas.ts` (verificado 2026-10-10) y `src/lib/library/puente-herramientas-creativas.ts`  
**Contrato:** §4.6 de `architecture/centro-creacion-biblioteca-calendarios-1218.md`

---

## Resumen ejecutivo

Se analizan 17 editores profesionales de foto, vídeo y audio de la Biblioteca para su integración en el Centro de Creación único. Todas son herramientas de código abierto (GPL, MIT, Apache-2.0, MPL-2.0, LGPL) que corren como **programas aparte** (app-nativa-puente, servicio-local, servidor-remoto, iframe-aislado, wasm-en-worker). **Ninguna exige recompilar ni reinstalar StarSeed OS**; el OS las controla desde neuronas de escritorio o servidores mediante CLI, MCP, Python, WebSocket o HTTP. Las de licencia GPL/AGPL se mantienen como procesos separados (regla de la casa).

---

## Tabla de análisis por herramienta

| Herramienta | Licencia | Plataformas | Peso aprox. | Integración | Área del centro | Requiere compilar OS |
|---|---|---|---|---|---|---|
| **GIMP** | GPL-3.0-or-later | macOS, Windows, Linux | ~300 MB (Flatpak) | app-nativa-puente (CLI, Python/Script-Fu) | Raster / Pintura / Retoque | No |
| **Krita** | GPL-3.0-or-later | macOS, Windows, Linux, Android | ~500 MB (Flatpak) | app-nativa-puente (CLI, Python/PyKrita) | Raster / Pintura / Animación 2D | No |
| **darktable** | GPL-3.0-or-later | macOS, Windows, Linux | ~200 MB (Flatpak) | app-nativa-puente (CLI darktable-cli, Lua) | Fotografía RAW / Revelado | No |
| **RawTherapee** | GPL-3.0-or-later | macOS, Windows, Linux | ~150 MB (Flatpak) | app-nativa-puente (CLI rawtherapee-cli) | Fotografía RAW / Revelado | No |
| **Inkscape** | GPL-2.0-or-later | macOS, Windows, Linux | ~200 MB (Flatpak) | app-nativa-puente (CLI --actions, Python/inkex) | Vector / Diseño / SVG | No |
| **Penpot** | MPL-2.0 | Web (autoalojado), macOS, Windows, Linux (servidor) | ~2 GB (Docker: Postgres + Valkey + backend) | servidor-remoto (HTTP, MCP, JS plugins) | Vector / Diseño colaborativo / Prototipado | No |
| **Kdenlive** | GPL-3.0-or-later | macOS, Windows, Linux | ~400 MB (Flatpak) | app-nativa-puente (CLI melt/MLT XML) | Vídeo / Composición / Línea de tiempo | No |
| **Shotcut** | GPL-3.0-or-later | macOS, Windows, Linux | ~300 MB (Flatpak) | app-nativa-puente (CLI melt/MLT XML) | Vídeo / Composición / Filtros GPU | No |
| **Olive** | GPL-3.0-or-later | macOS, Windows, Linux | ~200 MB (Flatpak) | app-nativa-puente (sin API externa) | Vídeo / Composición por nodos (alfa) | No |
| **Natron** | GPL-2.0-or-later | macOS, Windows, Linux | ~300 MB (Flatpak) | app-nativa-puente (Python, CLI NatronRenderer) | VFX / Composición por nodos / OpenFX | No |
| **Blender** | GPL-3.0-or-later | macOS, Windows, Linux | ~350 MB (Flatpak) | app-nativa-puente (Python bpy, CLI -b -P) | 3D / Modelado / Render / Vídeo | No |
| **Audacity** | GPL-3.0-only | macOS, Windows, Linux | ~100 MB (Flatpak) | app-nativa-puente (tubería mod-script-pipe) | Audio / Edición multipista | No |
| **Ardour** | GPL-2.0-or-later | macOS, Windows, Linux | ~500 MB (Flatpak) | app-nativa-puente (OSC, MIDI, Lua) | Audio / DAW profesional / Multipista | No |
| **LMMS** | GPL-2.0-or-later | macOS, Windows, Linux | ~150 MB (Flatpak) | app-nativa-puente (CLI render, MIDI) | Audio / Producción musical / Secuenciador | No |
| **OBS Studio** | GPL-2.0-or-later | macOS, Windows, Linux | ~150 MB (Flatpak) | app-nativa-puente (obs-websocket v5, Python, Lua) | Transmisión / Grabación / Escenas | No |
| **HyperFrames** | Apache-2.0 | Web (Node.js), macOS, Windows, Linux (servidor) | ~50 MB (npm) | servicio-local (CLI, JS SDK, WebCodecs) | Vídeo / Motion graphics / HTML→vídeo | No |
| **FFmpeg** | GPL-2.0-or-later (núcleo) / MIT (wrappers) | macOS, Windows, Linux, Web (WASM) | ~50 MB (binario) / 15 MB (WASM) | servicio-local (CLI), wasm-en-worker (ffmpeg.wasm) | Conversión / Codecs / Pipeline A/V | No |

---

## Detalle por herramienta

### 1. GIMP
- **Licencia:** GPL-3.0-or-later → solo como programa aparte.
- **Plataformas:** macOS, Windows, Linux (sin Android/iOS). Versión Flatpak `org.gimp.GIMP` 3.2.6 (2026-09-10).
- **Peso:** ~300 MB instalado.
- **Integración:** `app-nativa-puente`. Control por `gimp -i -b` (Script-Fu/Python 3) y CLI por lotes.
- **Área del centro:** Pestaña **Raster / Pintura / Retoque**. Cubre edición de capas, canales, máscaras, filtros GEGL, 32 bits/canal.
- **Requiere compilar OS:** No. Se lanza desde neurona de escritorio.

### 2. Krita
- **Licencia:** GPL-3.0-or-later → solo como programa aparte.
- **Plataformas:** macOS, Windows, Linux, Android. Flatpak `org.kde.krita` 5.3.3 (2026-07-23).
- **Peso:** ~500 MB instalado.
- **Integración:** `app-nativa-puente`. PyKrita para scripts; `krita --export` para lotes.
- **Área del centro:** Pestaña **Raster / Pintura / Animación 2D**. Motor de pinceles, capas, máscaras, trazado vectorial, animación frame-by-frame.
- **Requiere compilar OS:** No.

### 3. darktable
- **Licencia:** GPL-3.0-or-later → solo como programa aparte.
- **Plataformas:** macOS, Windows, Linux. Flatpak `org.darktable.Darktable` 5.6.2 (2026-10-04).
- **Peso:** ~200 MB instalado.
- **Integración:** `app-nativa-puente`. `darktable-cli` para procesamiento por lotes; API Lua para extensiones.
- **Área del centro:** Pestaña **Fotografía RAW / Revelado**. Revelado no destructivo, módulos de color, máscaras paramétricas.
- **Requiere compilar OS:** No.

### 4. RawTherapee
- **Licencia:** GPL-3.0-or-later → solo como programa aparte.
- **Plataformas:** macOS, Windows, Linux. Flatpak `com.rawtherapee.RawTherapee` 5.13 (2026-07-26).
- **Peso:** ~150 MB instalado.
- **Integración:** `app-nativa-puente`. `rawtherapee-cli` con perfiles `.pp3`.
- **Área del centro:** Pestaña **Fotografía RAW / Revelado**. Motor de color avanzado, perfiles de procesamiento.
- **Requiere compilar OS:** No.

### 5. Inkscape
- **Licencia:** GPL-2.0-or-later → solo como programa aparte.
- **Plataformas:** macOS, Windows, Linux. Flatpak `org.inkscape.Inkscape` 1.4.4 (2026-05-06).
- **Peso:** ~200 MB instalado.
- **Integración:** `app-nativa-puente`. `inkscape --actions=...` y extensiones `inkex` en Python.
- **Área del centro:** Pestaña **Vector / Diseño / SVG**. SVG nativo, nodos, booleanos, trazado de bitmap, filtros SVG.
- **Requiere compilar OS:** No.

### 6. Penpot
- **Licencia:** MPL-2.0 → enlazable con aviso (separable y reemplazable).
- **Plataformas:** Web autoalojada (Docker: Postgres + Valkey + backend). Funciona en cualquier navegador moderno.
- **Peso:** ~2 GB en servidor (contenedores).
- **Integración:** `servidor-remoto`. API HTTP, plugins JS, servidor MCP oficial. Requiere neurona de servidor (A1 Oracle), no cabe en Mac 8 GB.
- **Área del centro:** Pestaña **Vector / Diseño colaborativo / Prototipado**. SVG nativo, componentes, flex/grid, plugins, MCP.
- **Requiere compilar OS:** No. Se despliega en servidor aparte.

### 7. Kdenlive
- **Licencia:** GPL-3.0-or-later → solo como programa aparte.
- **Plataformas:** macOS, Windows, Linux. Flatpak `org.kde.kdenlive` 26.08.1 (2026-09-10).
- **Peso:** ~400 MB instalado.
- **Integración:** `app-nativa-puente`. Render por MLT (`melt`) desde proyectos `.mlt` XML.
- **Área del centro:** Pestaña **Vídeo / Composición / Línea de tiempo**. Multipista, proxies, efectos, subtítulos.
- **Requiere compilar OS:** No.

### 8. Shotcut
- **Licencia:** GPL-3.0-or-later → solo como programa aparte.
- **Plataformas:** macOS, Windows, Linux. Flatpak `org.shotcut.Shotcut` 26.9.27 (2026-09-27).
- **Peso:** ~300 MB instalado.
- **Integración:** `app-nativa-puente`. Proyectos MLT XML renderizables con `melt`.
- **Área del centro:** Pestaña **Vídeo / Composición / Filtros GPU**. Filtros GPU, subtítulos, sobre MLT/FFmpeg.
- **Requiere compilar OS:** No.

### 9. Olive
- **Licencia:** GPL-3.0-or-later → solo como programa aparte.
- **Plataformas:** macOS, Windows, Linux. Flatpak `org.olivevideoeditor.Olive` 0.1.2 (2019-11-11, alfa).
- **Peso:** ~200 MB instalado.
- **Integración:** `app-nativa-puente`. Sin API externa documentada.
- **Área del centro:** Pestaña **Vídeo / Composición por nodos (alfa)**. Compositor nodal de nueva generación.
- **Requiere compilar OS:** No. Formato de proyecto inestable (alfa).

### 10. Natron
- **Licencia:** GPL-2.0-or-later → solo como programa aparte.
- **Plataformas:** macOS, Windows, Linux. Flatpak `fr.natron.Natron` 2.5.0 (2022-11-26).
- **Peso:** ~300 MB instalado.
- **Integración:** `app-nativa-puente`. Python scripting, `NatronRenderer` modo sin pantalla, plugins OpenFX.
- **Área del centro:** Pestaña **VFX / Composición por nodos / OpenFX**. Compositor nodal profesional.
- **Requiere compilar OS:** No.

### 11. Blender
- **Licencia:** GPL-3.0-or-later → solo como programa aparte (proceso hijo por lista de argumentos).
- **Plataformas:** macOS, Windows, Linux. Flatpak `org.blender.Blender` / tags GitHub 5.2.3 (2026-10-22).
- **Peso:** ~350 MB instalado.
- **Integración:** `app-nativa-puente`. Python (`blender -b -P script.py`), CLI. El OS genera guiones desde trabajo 3D como dato.
- **Área del centro:** Pestaña **3D / Modelado / Render / Vídeo**. Suite completa: modelado, escultura, UV, nodos, animación, simulación, Cycles/EEVEE, composición, edición de vídeo.
- **Requiere compilar OS:** No. Ya integrado como conversor GLB (architecture/blender-3d.md).

### 12. Audacity
- **Licencia:** GPL-3.0-only → solo como programa aparte.
- **Plataformas:** macOS, Windows, Linux. Flatpak `org.audacityteam.Audacity` 3.7.8 (2026-05-26).
- **Peso:** ~100 MB instalado.
- **Integración:** `app-nativa-puente`. `mod-script-pipe` (tubería con nombre para órdenes de texto).
- **Área del centro:** Pestaña **Audio / Edición multipista**. Efectos, análisis, etiquetas.
- **Requiere compilar OS:** No. Nota: Tenacity es bifurcación comunitaria sin telemetría (GPL-2.0-or-later).

### 13. Ardour
- **Licencia:** GPL-2.0-or-later → solo como programa aparte.
- **Plataformas:** macOS, Windows, Linux. Flatpak `org.ardour.Ardour` 9.8.0 (2026-08-19).
- **Peso:** ~500 MB instalado.
- **Integración:** `app-nativa-puente`. OSC integrado, superficies MIDI (Mackie Control), scripting Lua.
- **Área del centro:** Pestaña **Audio / DAW profesional / Multipista**. Grabación, edición no destructiva, automatización, plugins, sincronía con vídeo.
- **Requiere compilar OS:** No.

### 14. LMMS
- **Licencia:** GPL-2.0-or-later → solo como programa aparte.
- **Plataformas:** macOS, Windows, Linux. Flatpak `io.lmms.LMMS` 1.2.2 (2020-07-04, versión antigua).
- **Peso:** ~150 MB instalado.
- **Integración:** `app-nativa-puente`. Render por CLI, entrada MIDI.
- **Área del centro:** Pestaña **Audio / Producción musical / Secuenciador**. Editor de patrones, piano roll, sintetizadores integrados.
- **Requiere compilar OS:** No.

### 15. OBS Studio
- **Licencia:** GPL-2.0-or-later → solo como programa aparte.
- **Plataformas:** macOS, Windows, Linux. Flatpak `com.obsproject.Studio` 32.2.2 (2026-08-14).
- **Peso:** ~150 MB instalado.
- **Integración:** `app-nativa-puente`. `obs-websocket` v5 (puerto 4455), scripting Python/Lua.
- **Área del centro:** Pestaña **Transmisión / Grabación / Escenas**. Escenas, fuentes, filtros, salidas RTMP/SRT/WHIP, plugins.
- **Requiere compilar OS:** No.

### 16. HyperFrames
- **Licencia:** Apache-2.0 → enlazable (permisiva).
- **Plataformas:** Node.js (servidor), Web (embebible), macOS, Windows, Linux (servidor).
- **Peso:** ~50 MB (npm `hyperframes` 0.8.172, 2026-10-18).
- **Integración:** `servicio-local`. CLI para renderizado, SDK JS para edición programática, WebCodecs. Corre en neurona con recursos.
- **Área del centro:** Pestaña **Vídeo / Motion graphics / HTML→vídeo**. Convierte HTML/CSS/animaciones a MP4/WebM/MOV/GIF/PNG/HLS determinista.
- **Requiere compilar OS:** No. Telemetría siempre apagada. Studio (editor visual) es `solo-enlace` por GSAP.

### 17. FFmpeg
- **Licencia:** GPL-2.0-or-later (núcleo con x264, etc.) / MIT (wrappers). El WASM `@ffmpeg/core` incluye librerías GPL.
- **Plataformas:** macOS, Windows, Linux, Web (WASM en Worker).
- **Peso:** ~50 MB (binario) / ~15 MB (WASM `@ffmpeg/ffmpeg` 0.12.15).
- **Integración:** `servicio-local` (CLI), `wasm-en-worker` (ffmpeg.wasm). El WASM debe cargarse como recurso aparte (CDN/archivo estático con SRI), **nunca empaquetado en el bundle del OS**.
- **Área del centro:** Pestaña **Conversión / Codecs / Pipeline A/V**. Convierte, recorta, concatena, filtra audio/vídeo. Base de MLT (Kdenlive, Shotcut), Editly, Mediabunny.
- **Requiere compilar OS:** No.

---

## Modos de integración en el Centro de Creación

| Modo | Herramientas | Descripción |
|---|---|---|
| **app-nativa-puente** | GIMP, Krita, darktable, RawTherapee, Inkscape, Kdenlive, Shotcut, Olive, Natron, Blender, Audacity, Ardour, LMMS, OBS Studio | Programa de escritorio aparte. El OS lo controla desde neurona de escritorio (CLI, Python, MIDI/OSC, tubería, MCP). GPL/AGPL: proceso hijo, sin enlazar. |
| **servidor-remoto** | Penpot | Servidor autoalojado (Docker). El OS llama por HTTP/MCP. Requiere neurona de servidor (A1). |
| **servicio-local** | HyperFrames, FFmpeg (CLI), MLT, Editly, Stirling-PDF, LibreOffice, SuperCollider | Servicio en neurona con recursos. El OS llama por HTTP/CLI y pasa solo parámetros. |
| **iframe-aislado** | PhotoCraft, VectorCraft, FigCraft, LightCraft, PdfCraft, DesignCraft, GridCraft, DeckCraft, miniPaint, Graphite, OpenCut, Excalidraw, draw.io, SVG-Edit, Jitsi Meet | Build web (WASM/JS) alojado en origen aparte, sandbox. Control «solo ventana» + archivos. |
| **wasm-en-worker** | ffmpeg.wasm, VTracer, Typst, D2, Graphviz, WebPd, faustwasm, Csound, Glicol, dotLottie, Rive, MaterialX, three.tsl | Módulo WASM en Worker, nunca en hilo principal. Control por mensajes. |
| **libreria-js** | Fabric.js, Konva, PixiJS, Excalidraw (React), Mermaid, pdf-lib, pdf.js, wavesurfer, Tone.js, Motion, Mediabunny, WebCodecs, SpessaSynth, xyflow | Importada en el paquete de la Biblioteca, detrás de parámetros del átomo. |
| **solo-enlace** | tldraw, Remotion, HyperFrames Studio, GSAP | Licencia restrictiva (source-available, NC, comercial). Solo ficha y enlace en Biblioteca. |

---

## Áreas del Centro de Creación cubiertas

| Área (pestaña) | Herramientas principales |
|---|---|
| **Raster / Pintura / Retoque** | GIMP, Krita, PhotoCraft, miniPaint |
| **Vector / Diseño / SVG** | Inkscape, Penpot, VectorCraft, FigCraft, Graphite, SVG-Edit |
| **Fotografía RAW / Revelado** | darktable, RawTherapee, LightCraft, RapidRAW |
| **Vídeo / Composición / Línea de tiempo** | Kdenlive, Shotcut, Olive, OpenShot, FilmCraft |
| **VFX / Composición por nodos** | Natron, Olive |
| **3D / Modelado / Render** | Blender, BlenderMCP, SculptGL, Dust3D |
| **Audio / Edición multipista** | Audacity, Tenacity, Ardour, openDAW, GridSound |
| **Audio / DAW profesional** | Ardour |
| **Audio / Producción musical** | LMMS, Surge XT, Cardinal, VCV Rack, Pure Data, Sonic Pi |
| **Transmisión / Grabación** | OBS Studio, MediaMTX, Owncast, LiveKit, Jitsi Meet |
| **Motion graphics / HTML→vídeo** | HyperFrames, EffectCraft, Remotion (solo enlace), GSAP (solo enlace) |
| **Conversión / Codecs** | FFmpeg (CLI + WASM), MLT, Editly, Mediabunny, WebCodecs |

---

## Conclusiones y pasos siguientes

1. **Todas las 17 herramientas analizadas son integrables sin recompilar StarSeed OS.** Se controlan como programas aparte o servicios en neuronas/servidores.
2. **Las GPL/AGPL (11 de 17) exigen proceso separado:** el OS nunca las enlaza ni ejecuta su código en su hilo. Esto ya está documentado en `architecture/protomolecula-catalogo.md` y se respeta.
3. **Penpot y HyperFrames** son las únicas que corren como servicios web/servidor y requieren neurona con recursos (A1 Oracle o similar).
4. **FFmpeg (WASM)** debe cargarse como recurso aparte con SRI, nunca en el bundle.
5. **Olive** está en alfa (formato inestable); **LMMS** versión Flatpak antigua (2020); **Natron** sin actualizar desde 2022.
6. **Próximas tareas (cola de seguimiento, ≤3 archivos cada una):**
   - Cablear `app-nativa-puente` genérico en `src/lib/creacion/puente-nativo.ts` (CLI, Python, tubería, MCP).
   - Registrar cada herramienta en `src/lib/creacion/registro.ts` con su `HerramientaCreacion` (id, área, ventana, visibilidad, permisos).
   - Añadir pestañas por defecto en `src/lib/creacion/pestanas.ts` para las 6 áreas principales.
   - Documentar flujos de trabajo por área en `architecture/centro-creacion-flujos.md`.

---

## Archivo JSON para cola de seguimiento

Ver `config/creacion-herramientas-1218.json` (lista de tareas ≤3 archivos, prompts listos para el enjambre).