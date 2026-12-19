# Centro de Creación · Herramientas nativas y profesionales de la Biblioteca (Contrato 1218)

Contrato para la integración de editores profesionales de foto, vídeo y audio desde la Biblioteca de StarSeed OS.

## 1. Herramientas analizadas

- **GIMP** (`GNOME/gimp`): Editor raster avanzado. Licencia GPL-3.0. Plataformas: Linux, macOS, Windows. Peso medio-alto (~300MB). Modo de integración: Lanzador nativo o contenedor/CLI en servidor. Área: fotografía y retoque gráfico. Reinstalar el OS: no.
- **Krita** (`KritaOrg/krita`): Pintura digital y raster. Licencia GPL-3.0. Plataformas: Linux, macOS, Windows. Peso medio (~200MB). Modo de integración: Lanzador nativo. Área: ilustración y diseño gráfico. Reinstalar el OS: no.
- **darktable** (`darktable-org/darktable`): Revelado RAW y fotografía. Licencia GPL-3.0. Plataformas: Linux, macOS, Windows. Peso medio (~150MB). Modo de integración: Lanzador nativo o CLI. Área: fotografía. Reinstalar el OS: no.
- **RawTherapee** (`Beep6581/RawTherapee`): Revelado RAW. Licencia GPL-3.0. Plataformas: Linux, macOS, Windows. Peso medio (~100MB). Modo de integración: Lanzador nativo. Área: fotografía. Reinstalar el OS: no.
- **Inkscape** (`GNOME/inkscape`): Gráficos vectoriales. Licencia GPL-3.0. Plataformas: Linux, macOS, Windows. Peso medio (~150MB). Modo de integración: Lanzador nativo o web (WASM/servidor). Área: diseño vectorial. Reinstalar el OS: no.
- **Penpot** (`penpot/penpot`): Diseño colaborativo web. Licencia MPL-2.0. Plataformas: Web / Docker. Peso ligero/medio. Modo de integración: Web incrustada (iframe/servidor local). Área: diseño de interfaz. Reinstalar el OS: no.
- **Kdenlive** (`KDE/kdenlive`): Editor de vídeo no lineal. Licencia GPL-3.0. Plataformas: Linux, macOS, Windows. Peso medio-alto (~200MB). Modo de integración: Lanzador nativo o CLI FFmpeg. Área: vídeo. Reinstalar el OS: no.
- **Shotcut** (`mltframework/shotcut`): Editor de vídeo. Licencia GPL-3.0. Plataformas: Linux, macOS, Windows. Peso medio (~150MB). Modo de integración: Lanzador nativo. Área: vídeo. Reinstalar el OS: no.
- **Olive** (`olive-editor/olive`): Editor de vídeo no lineal. Licencia GPL-3.0. Plataformas: Linux, macOS, Windows. Peso medio (~100MB). Modo de integración: Lanzador nativo. Área: vídeo. Reinstalar el OS: no.
- **Natron** (`NatronGitHub/Natron`): Composición de vídeo y efectos visuales (VFX). Licencia GPL-2.0. Plataformas: Linux, macOS, Windows. Peso medio (~100MB). Modo de integración: Lanzador nativo. Área: vídeo / VFX. Reinstalar el OS: no.
- **Blender** (`blender/blender`): Suite 3D, animación y edición de vídeo. Licencia GPL-3.0 (y otras). Plataformas: Linux, macOS, Windows. Peso alto (~500MB). Modo de integración: Lanzador nativo o CLI servidor. Área: 3D y vídeo. Reinstalar el OS: no.
- **Audacity** (`audacity/audacity`): Edición de audio multipista. Licencia GPL-2.0 / GPL-3.0. Plataformas: Linux, macOS, Windows. Peso ligero (~50MB). Modo de integración: Lanzador nativo. Área: audio. Reinstalar el OS: no.
- **Ardour** (`Ardour/ardour`): Estación de trabajo de audio digital (DAW). Licencia GPL-2.0. Plataformas: Linux, macOS, Windows. Peso medio (~150MB). Modo de integración: Lanzador nativo. Área: audio / música. Reinstalar el OS: no.
- **LMMS** (`LMMS/lmms`): Producción de música (DAW/MIDI). Licencia GPL-2.0. Plataformas: Linux, macOS, Windows. Peso medio (~100MB). Modo de integración: Lanzador nativo. Área: audio / música. Reinstalar el OS: no.
- **OBS Studio** (`obsproject/obs-studio`): Grabación y streaming. Licencia GPL-2.0. Plataformas: Linux, macOS, Windows. Peso medio (~150MB). Modo de integración: Lanzador nativo. Área: vídeo / transmisión. Reinstalar el OS: no.
- **HyperFrames** (`hyperframes/hyperframes`): Renderizado web de vídeo. Licencia MIT. Plataformas: Web / Servidor. Modo de integración: Web incrustada / servidor Node. Área: vídeo. Reinstalar el OS: no.
- **FFmpeg** (`FFmpeg/FFmpeg`): Procesamiento multimedia CLI. Licencia LGPL-2.1+ / GPL-2.1+. Plataformas: Todas. Peso ligero (~50MB binario). Modo de integración: CLI en servidor / WebAssembly. Área: vídeo y audio. Reinstalar el OS: no.

## 2. Reglas de integración
- Ninguna de estas herramientas requiere reinstalar StarSeed OS; se integran mediante fichas en la Biblioteca, lanzadores de escritorio seguros, contenedores o servicios web/CLI autorizados.
- La ejecución nativa avanzada requiere aprobación del dueño (Maggasukha) cuando compila código en el nodo local.
