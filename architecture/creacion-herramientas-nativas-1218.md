# Herramientas nativas de creación desde la Biblioteca · Análisis 1218

> Contrato §4.6: análisis de los repos de la Biblioteca para editores profesionales de foto, vídeo y audio. Cada herramienta se vincula a su área del Centro de Creación único y es configurable por persona, Protomolécula, Astraura, agentes y bots. Instalar una app nativa que requiera compilar o reinstalar StarSeed OS necesita el visto bueno de Maggasukha.

---

## Tabla resumen

| Herramienta | Licencia | Plataformas | Peso aprox. | Integración | Área del Centro | Requiere recompilar OS |
|-------------|----------|-------------|-------------|-------------|-----------------|------------------------|
| GIMP | GPL-3.0+ | Linux, macOS, Windows | ~300 MB | Lanzador nativo / Flatpak | Foto (raster) | No |
| Krita | GPL-3.0+ | Linux, macOS, Windows | ~500 MB | Lanzador nativo / AppImage | Foto (raster) / Pintura digital | No |
| darktable | GPL-3.0+ | Linux, macOS, Windows | ~100 MB | Lanzador nativo / Flatpak | Foto (revelado RAW) | No |
| RawTherapee | GPL-3.0+ | Linux, macOS, Windows | ~80 MB | Lanzador nativo / Flatpak | Foto (revelado RAW) | No |
| Inkscape | GPL-2.0+ | Linux, macOS, Windows | ~200 MB | Lanzador nativo / Flatpak | Vector | No |
| Penpot | AGPL-3.0+ | Web (autoalojado) | ~500 MB (Docker) | Web incrustada / MCP | Vector / UI / Pizarras | No |
| Kdenlive | GPL-3.0+ | Linux, macOS, Windows | ~300 MB | Lanzador nativo / Flatpak / AppImage | Vídeo (timeline) | No |
| Shotcut | GPL-3.0+ | Linux, macOS, Windows | ~200 MB | Lanzador nativo / Flatpak | Vídeo (timeline) | No |
| Olive | GPL-3.0+ | Linux, macOS, Windows | ~150 MB | Lanzador nativo / AppImage | Vídeo (timeline) | No |
| Natron | GPL-3.0+ | Linux, macOS, Windows | ~200 MB | Lanzador nativo / Flatpak | Vídeo (composición nodal) | No |
| Blender | GPL-3.0+ | Linux, macOS, Windows | ~350 MB | Lanzador nativo / MCP | 3D / Vídeo / Render | No |
| Audacity | GPL-3.0+ (con cláusula) | Linux, macOS, Windows | ~100 MB | Lanzador nativo / Flatpak | Audio (edición) | No |
| Ardour | GPL-3.0+ | Linux, macOS, Windows | ~200 MB | Lanzador nativo / Flatpak | Audio (DAW multitrack) | No |
| LMMS | GPL-3.0+ | Linux, macOS, Windows | ~100 MB | Lanzador nativo / Flatpak | Audio (producción musical) | No |
| OBS Studio | GPL-2.0+ | Linux, macOS, Windows | ~150 MB | Lanzador nativo / Flatpak | Vídeo (captura/streaming) | No |
| HyperFrames | Apache-2.0 | Web (Node.js) | ~50 MB (npm) | Web incrustada / CLI / Skill | Vídeo / Timeline / Motion graphics | No |
| FFmpeg | LGPL-2.1+ / GPL-2.0+ | Linux, macOS, Windows, Web (WASM) | ~50 MB | CLI en servidor / WASM en web | Vídeo / Audio / Transcodificación / LUT | No |

---

## Detalle por herramienta

### 1. GIMP (GNU Image Manipulation Program)

- **Licencia:** GPL-3.0-or-later
- **Plataformas:** Linux (Flatpak, Snap, paquete nativo), macOS (DMG, Homebrew), Windows (instalador, Winget, Scoop)
- **Peso:** ~300 MB instalado
- **Modo de integración:** Lanzador nativo. Se abre como ventana de escritorio desde el Centro de Creación (`ventana: true` en el registro). No hay versión web oficial; PhotoGIMP (parche de interfaz) ya está en `config/repos-libreria-1213.json` como `lib-diolinux-photogimp`.
- **Área del Centro:** Foto → Raster (edición de píxeles, retoque, composición)
- **Requiere recompilar OS:** No. Es un programa aparte; el OS solo lanza el binario instalado en la máquina del usuario.
- **Notas:** PhotoGIMP (Diolinux/PhotoGIMP) adapta atajos e interfaz a Photoshop; se registra como ficha separada. GIMP 3.0 (2024) usa GTK3.

### 2. Krita

- **Licencia:** GPL-3.0-or-later
- **Plataformas:** Linux (AppImage, Flatpak, Snap), macOS (DMG), Windows (instalador, Scoop, Winget)
- **Peso:** ~500 MB instalado (AppImage ~300 MB)
- **Modo de integración:** Lanzador nativo (AppImage preferido en Linux). Se abre como ventana de escritorio. Ya figura en `puente-herramientas-creativas.ts` (`superficies: ["metagenesis", "genesis", "protomolecula"]`, `formatos: ["raster"]`).
- **Área del Centro:** Foto → Raster / Pintura digital (brushes, capas, animación 2D)
- **Requiere recompilar OS:** No. Programa aparte; el OS lanza el AppImage o binario instalado.
- **Notas:** Soporta OpenRaster, PSD, EXR. Bueno para concept art y texturas 3D.

### 3. darktable

- **Licencia:** GPL-3.0-or-later
- **Plataformas:** Linux (Flatpak, paquete nativo), macOS (DMG), Windows (instalador)
- **Peso:** ~100 MB instalado
- **Modo de integración:** Lanzador nativo. Se abre como ventana de escritorio. Flujo no destructivo de revelado RAW.
- **Área del Centro:** Foto → Revelado RAW (gestión de catálogo, módulos de revelado, exportación)
- **Requiere recompilar OS:** No. Programa aparte.
- **Notas:** Equivalente abierto a Lightroom. Usa OpenCL para aceleración GPU. Base de datos SQLite local.

### 4. RawTherapee

- **Licencia:** GPL-3.0-or-later
- **Plataformas:** Linux (Flatpak, AppImage, paquete nativo), macOS (DMG), Windows (instalador, Scoop)
- **Peso:** ~80 MB instalado
- **Modo de integración:** Lanzador nativo. Ventana de escritorio. Enfoque en calidad de revelado y control fino.
- **Área del Centro:** Foto → Revelado RAW (procesamiento de alta precisión, perfiles de cámara)
- **Requiere recompilar OS:** No. Programa aparte.
- **Notas:** Motor de procesamiento de 32 bits float. Perfiles DCP/ICC. Línea de comandos `rawtherapee-cli` para procesamiento por lotes en servidor.

### 5. Inkscape

- **Licencia:** GPL-2.0-or-later
- **Plataformas:** Linux (Flatpak, Snap, paquete nativo), macOS (DMG, Homebrew), Windows (instalador, Winget, Scoop)
- **Peso:** ~200 MB instalado
- **Modo de integración:** Lanzador nativo. Ventana de escritorio. Ya figura en `puente-herramientas-creativas.ts` (`superficies: ["metagenesis", "genesis", "poligenesis", "protomolecula", "lienzo-universal"]`, `formatos: ["vector"]`).
- **Área del Centro:** Vector (dibujo SVG, ilustración, logos, diagramas)
- **Requiere recompilar OS:** No. Programa aparte.
- **Notas:** SVG 2 parcial, exportación a PNG/PDF/EPS. CLI `inkscape --export-type=png` para renderizado en servidor.

### 6. Penpot

- **Licencia:** AGPL-3.0-or-later
- **Plataformas:** Web (autoalojado con Docker/Podman). Requiere PostgreSQL + Redis.
- **Peso:** ~500 MB en imágenes Docker (backend + frontend)
- **Modo de integración:** Web incrustada (iframe en el Centro de Creación) + MCP oficial (`penpot/penpot-mcp`). Ya figura en `puente-herramientas-creativas.ts` (`superficies: ["genesis", "poligenesis", "protomolecula", "lienzo-universal", "pizarras"]`, `formatos: ["vector", "pizarra"]`) y en `config/repos-libreria-1020c.json` como `lib-penpot`.
- **Área del Centro:** Vector / UI / Pizarras (diseño de interfaces, sistemas de diseño, prototipado, pizarras colaborativas)
- **Requiere recompilar OS:** No. Se autoaloja en un nodo (A1, neurona, servidor del usuario). El OS incrusta la URL y usa el MCP para que Astraura/agentes lean y creen diseños.
- **Notas:** AGPL: si se modifica y se sirve en red, hay que publicar el código. El OS lo usa como servicio externo (conector), no se enlaza en el código del OS.

### 7. Kdenlive

- **Licencia:** GPL-3.0-or-later
- **Plataformas:** Linux (Flatpak, AppImage, paquete nativo), macOS (DMG), Windows (instalador, Scoop, Winget)
- **Peso:** ~300 MB instalado (AppImage ~250 MB)
- **Modo de integración:** Lanzador nativo (AppImage preferido). Ventana de escritorio. Ya figura en `puente-herramientas-creativas.ts` (`superficies: ["metagenesis", "protomolecula", "lienzo-universal"]`, `formatos: ["video", "timeline"]`).
- **Área del Centro:** Vídeo → Timeline (edición no lineal multipista, efectos, transiciones, clave cromática)
- **Requiere recompilar OS:** No. Programa aparte. Usa MLT Framework y FFmpeg por debajo.
- **Notas:** Perfiles de exportación personalizables. Proyecto guardado como `.kdenlive` (XML). Puede renderizar en cola desde CLI (`kdenlive_render`).

### 8. Shotcut

- **Licencia:** GPL-3.0-or-later
- **Plataformas:** Linux (Flatpak, Snap, AppImage), macOS (DMG), Windows (instalador, Scoop, Winget)
- **Peso:** ~200 MB instalado
- **Modo de integración:** Lanzador nativo. Ventana de escritorio. Basado en MLT igual que Kdenlive.
- **Área del Centro:** Vídeo → Timeline (edición simple, filtros GPU, soporte 4K/HDR)
- **Requiere recompilar OS:** No. Programa aparte.
- **Notas:** Interfaz más sencilla que Kdenlive. CLI `shotcut` para automatización básica.

### 9. Olive

- **Licencia:** GPL-3.0-or-later
- **Plataformas:** Linux (AppImage, Flatpak), macOS (DMG), Windows (instalador)
- **Peso:** ~150 MB instalado (AppImage ~120 MB)
- **Modo de integración:** Lanzador nativo (AppImage). Ventana de escritorio. Ya figura en `puente-herramientas-creativas.ts` (`superficies: ["metagenesis", "protomolecula", "lienzo-universal"]`, `formatos: ["video"]`).
- **Área del Centro:** Vídeo → Timeline (edición nodal/híbrida, caché de frames, nodo de color)
- **Requiere recompilar OS:** No. Programa aparte. En desarrollo activo (0.2.x alfa).
- **Notas:** Motor de renderizado propio (Vulkan/Metal). Nodos de efectos. Aún en alfa; no para producción crítica.

### 10. Natron

- **Licencia:** GPL-3.0-or-later
- **Plataformas:** Linux (Flatpak, AppImage, paquete nativo), macOS (DMG), Windows (instalador)
- **Peso:** ~200 MB instalado
- **Modo de integración:** Lanzador nativo. Ventana de escritorio. Ya figura en `puente-herramientas-creativas.ts` (`superficies: ["metagenesis", "protomolecula", "lienzo-universal"]`, `formatos: ["video"]`).
- **Área del Centro:** Vídeo → Composición nodal (VFX, tracking, rotoscopia, keying, OpenFX)
- **Requiere recompilar OS:** No. Programa aparte. Similar a Nuke.
- **Notas:** Python API para automatización. Plugins OpenFX. CLI `natronRenderer` para render en granja.

### 11. Blender

- **Licencia:** GPL-3.0-or-later (el programa; lo que creas es tuyo)
- **Plataformas:** Linux (Flatpak, Snap, paquete nativo, tar.bz2), macOS (DMG, Homebrew), Windows (instalador, Winget, Scoop)
- **Peso:** ~350 MB instalado (346 MB en Mac via Homebrew)
- **Modo de integración:** Lanzador nativo + MCP oficial (`ahujasid/mcp-for-blender` en `config/repos-libreria-1205.json` como `lib-blender-mcp`). Ya figura en `puente-herramientas-creativas.ts` (`superficies: ["metagenesis", "genesis", "protomolecula", "lienzo-universal"]`, `formatos: ["3d", "video"]`) y en `repos-os.ts` como `repo-blender` (`comingSoon: true`).
- **Área del Centro:** 3D / Vídeo / Render (modelado, escultura, animación, simulación, render Cycles/EEVEE, exportación GLB/USD)
- **Requiere recompilar OS:** No. Programa aparte en la neurona del usuario. El OS mide capacidad (GPU, VRAM, RAM) y adapta la cola de render. MCP permite a Astraura/agentes controlar Blender (puerto 9876).
- **Notas:** `comingSoon` en la Biblioteca hasta que el render punta a punta esté comprobado en la Mac. Exportación GLB para la web (three.js en Protomolécula).

### 12. Audacity

- **Licencia:** GPL-3.0-or-later (con cláusula de marca: "Audacity®" es marca registrada)
- **Plataformas:** Linux (Flatpak, Snap, paquete nativo), macOS (DMG, Homebrew), Windows (instalador, Winget, Scoop)
- **Peso:** ~100 MB instalado
- **Modo de integración:** Lanzador nativo. Ventana de escritorio. Ya figura en `puente-herramientas-creativas.ts` (`superficies: ["metagenesis", "protomolecula"]`, `formatos: ["audio"]`).
- **Área del Centro:** Audio → Edición (cortar, copiar, efectos, reducción de ruido, análisis espectral, multipista básico)
- **Requiere recompilar OS:** No. Programa aparte.
- **Notas:** CLI `audacity --batch` para procesamiento por lotes. Nyquist para plugins. Forks: Tenacity (sin telemetría), DarkAudacity.

### 13. Ardour

- **Licencia:** GPL-3.0-or-later (código; nombre "Ardour" es marca)
- **Plataformas:** Linux (Flatpak, paquete nativo, tarball), macOS (DMG, suscripción para builds oficiales), Windows (instalador, suscripción para builds oficiales)
- **Peso:** ~200 MB instalado
- **Modo de integración:** Lanzador nativo. Ventana de escritorio. DAW profesional multipista.
- **Área del Centro:** Audio → DAW (grabación multipista, edición no destructiva, mezcla, automatización, plugins LV2/VST3/AU, sesión JACK/PipeWire)
- **Requiere recompilar OS:** No. Programa aparte. Requiere JACK o PipeWire en Linux para baja latencia.
- **Notas:** Builds oficiales en macOS/Windows son de pago (suscripción) para financiar el proyecto; código fuente libre. En Linux, Flatpak es gratis. Sesión `.ardour` (XML + audio).

### 14. LMMS (Linux MultiMedia Studio)

- **Licencia:** GPL-3.0-or-later
- **Plataformas:** Linux (Flatpak, Snap, paquete nativo, AppImage), macOS (DMG), Windows (instalador, Scoop, Winget)
- **Peso:** ~100 MB instalado
- **Modo de integración:** Lanzador nativo. Ventana de escritorio. DAW basada en patrones/piano roll.
- **Área del Centro:** Audio → Producción musical (secuenciador, sintetizadores integrados, samples, VST, exportación WAV/OGG/MP3)
- **Requiere recompilar OS:** No. Programa aparte.
- **Notas:** Similar a FL Studio en workflow. SoundFont2, VST2 (Linux/Windows), LADSPA. Proyecto `.mmpz` (XML comprimido).

### 15. OBS Studio

- **Licencia:** GPL-2.0-or-later
- **Plataformas:** Linux (Flatpak, Snap, paquete nativo), macOS (DMG, Homebrew), Windows (instalador, Winget, Scoop)
- **Peso:** ~150 MB instalado
- **Modo de integración:** Lanzador nativo. Ventana de escritorio. Captura de pantalla, ventana, cámara, audio; streaming (RTMP/SRT), grabación local.
- **Área del Centro:** Vídeo → Captura / Streaming (escenas, fuentes, filtros, transiciones, WebSocket para control remoto)
- **Requiere recompilar OS:** No. Programa aparte. WebSocket `obs-websocket` (puerto 4455) permite control desde Astraura/agentes.
- **Notas:** Plugin `obs-websocket` incluido desde 28.0. OpenScreen (en `repos-libreria-1205.json`) es alternativa web con MCP.

### 16. HyperFrames

- **Licencia:** Apache-2.0
- **Plataformas:** Web (Node.js ≥ 22, npm `npx hyperframes`). Corre en cualquier navegador con WebGPU/WebGL2.
- **Peso:** ~50 MB (dependencias npm)
- **Modo de integración:** Web incrustada (iframe / componente React en el Centro) + CLI (`npx hyperframes render`) + Skill para agentes (`heygen-com/hyperframes` skills en `config/skills-seleccion-1213.json`). Ya figura en `puente-herramientas-creativas.ts` (`superficies: ["metagenesis", "genesis", "protomolecula", "lienzo-universal"]`, `formatos: ["video", "timeline"]`).
- **Área del Centro:** Vídeo / Timeline / Motion graphics (composiciones declarativas en código, render en servidor o navegador, plantillas, sincronía al ritmo)
- **Requiere recompilar OS:** No. Es una librería npm + CLI; se usa desde el OS como skill de Astraura/agentes y como componente web en los lienzos.
- **Notas:** Remotion (núcleo) pide licencia de empresa para uso comercial; gratis para personas y equipos pequeños. El OS usa HyperFrames (wrapper open source) y skills propias (`reverse-any-video`, `video-shotcraft`, `brag`).

### 17. FFmpeg

- **Licencia:** LGPL-2.1+ (builds típicas) / GPL-2.0+ (con `--enable-gpl --enable-nonfree`)
- **Plataformas:** Linux, macOS, Windows, Web (WASM via `@ffmpeg/ffmpeg` o `ffmpeg.wasm`), Android, iOS
- **Peso:** ~50 MB binario estático; ~10 MB WASM
- **Modo de integración:** CLI en servidor (neuronas, A1, granja de render) + WASM en web (lado cliente para transcodificación ligera). Ya figura en `puente-herramientas-creativas.ts` (`superficies: ["metagenesis", "protomolecula", "lienzo-universal"]`, `formatos: ["video", "audio", "color-lut"]`).
- **Área del Centro:** Vídeo / Audio / Transcodificación / LUT (motor universal: convertir, cortar, concatenar, filtros, escalado, codificación, LUT 3D, análisis)
- **Requiere recompilar OS:** No. Binario externo o WASM. El OS lo invoca como herramienta de línea de órdenes desde scripts de arsenal (`scripts/arsenal/*.sh`), workers de render, y APIs de conversión.
- **Notas:** Build GPL incluye codecs patentados (H.264, H.265, AAC); para distribución en el OS se usa build LGPL (codecs libres: VP9, AV1, Opus, FLAC) o se delega al usuario. WASM (~10 MB) para conversión en el navegador sin servidor.

---

## Reglas de integración en el Centro de Creación

1. **Lanzador nativo** (GIMP, Krita, darktable, RawTherapee, Inkscape, Kdenlive, Shotcut, Olive, Natron, Blender, Audacity, Ardour, LMMS, OBS Studio): el Centro registra la herramienta con `ventana: true` y `cargar()` perezosa que abre el binario instalado en la máquina del usuario (vía `desktop-store` + `starseed:creacion:abrir`). No se descarga ni instala nada desde el OS.

2. **Web incrustada** (Penpot, HyperFrames): el Centro incrusta la URL del servicio autoalojado (Penpot) o el componente React (HyperFrames) en una pestaña/ventana. Requiere que el servicio esté accesible (nodo del usuario, A1, o nube).

3. **CLI en servidor** (FFmpeg, rawtherapee-cli, kdenlive_render, natronRenderer, blender -b, obs-websocket): el Centro expone acciones vía `/api/creacion/orden` que ejecutan la CLI en la neurona del usuario o en la granja de render (A1, Maggabox). Astraura y la Protomolécula las invocan por el bus de eventos.

4. **MCP** (Blender MCP, Penpot MCP, OpenScreen MCP): los IDE (Claude, Codex, Hermes, Antigravity) y Astraura usan el MCP para leer/crear/controlar la herramienta. El Centro lista los MCP disponibles en la pestaña "Conectores".

5. **Skill de agente** (HyperFrames skills, Video ShotCraft, Rough Cut, Storyboard, Lemo-Opuscar): instaladas en los IDE y disponibles para Astraura/agentes. El Centro las muestra en la pestaña "Habilidades".

---

## Visto bueno de Maggasukha (requerido si…)

- La herramienta **exige compilar desde fuente** en la máquina del usuario (no hay binario oficial para su arquitectura).
- La herramienta **requiere reinstalar o modificar StarSeed OS** (kernel, systemd, drivers, variables de entorno globales, `/etc`, `launchd`).
- La herramienta **tiene licencia no compatible** (NC, PolyForm, FSL, comercial) y el OS quiere distribuir su build o integrar su código.

**Ninguna de las 17 herramientas analizadas requiere recompilar o reinstalar StarSeed OS.** Todas se distribuyen como binarios oficiales (AppImage, Flatpak, DMG, instalador Windows, tar.bz2, Docker, npm, WASM) y corren en espacio de usuario. El OS solo lanza, incrusta o invoca por CLI/MCP.

---

## Próximos pasos (cola de seguimiento)

Ver `config/creacion-herramientas-1218.json` para la lista de tareas (≤ 3 archivos por tarea) que cablean cada herramienta en el registro del Centro de Creación (`src/lib/creacion/registro.ts`), pestañas (`src/lib/creacion/pestanas.ts`), ventanas (`desktop-store`), control remoto (`/api/creacion/orden`), clic derecho (`src/lib/creacion/propiedad.ts`), diseños (`src/lib/creacion/disenos.ts`) y proyectos (`src/lib/creacion/proyectos.ts`).