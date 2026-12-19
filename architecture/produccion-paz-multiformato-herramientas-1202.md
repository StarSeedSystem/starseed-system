# Arquitectura · Producción Multiformato Multiagente (#03 «Una solución para la paz :)») e Integración de Herramientas Abiertas en StarSeed OS

**Estado:** Contrato activo de Dirección Principal de Diseño (Antigravity IDE · relevo 01-12 → 05-12-2026)  
**Complementa a:** `architecture/relevo-direccion-antigravity-1201.md` (incluida regla §0 del 02-12 00:00), `architecture/canal-diseno-metagenesis-principal-1202.md`, `architecture/taller-produccion-1201.md`, `architecture/motores-diseno-1201.md`, `architecture/biblioteca-capas-cuenta-1201.md`, `architecture/protomolecula.md`.

---

## 1. Propósito editorial, filosofía y reglas innegociables

1. **Obra #03 «Una solución para la paz :)» (máster 8:51 · corte 5:00 · 3 cápsulas 9:16 < 60 s · carrusel 4:5 · hilo):**
   - **Tesis (Buckminster Fuller):** *«No esperes al colapso: construye paz activa en comunidad hoy.»* — revolución de diseño, periodismo de soluciones y demostración viva sin «pornografía del desastre».
   - **Tríada / Filosofía traducida a imagen:**
     - **Ontocracia:** composición serena, 1 solo **Foco Consciente** por plano, orden por relevancia verificada.
     - **Ciberdelia:** paisajes bioluminiscentes vivos de datos y conocimiento compartido.
     - **Transhumanismo:** Astraura / Aurora acompaña desde el **Zenith (`#007FFF`)** como exocórtex sereno en el momento justo.
     - **Comunismo (procomún):** democracia directa (`Horizonte #10B981`), educación libre (`Lógica #FFBF00`) y cultura interconectada sin muros de pago ni ego.
2. **Reglas operativas duras (§0):**
   - **Puerta de verificación:** ningún archivo del taller entra a carpetas definitivas (Biblioteca/Maggabox `capas_privadas/maggasukha/produccion-starseed/` ni copia en Google Drive) sin verificación visual/documental explícita de la Dirección Principal de Diseño (`taller_produccion.py ... --entregar "<director>"`). Todo desarrollo previo permanece en `en_revision` (local + `~/StarSeed-almacen/revision-taller/`).
   - **Cero nombres de personas en pantalla:** ni el nombre civil ni «Maggasukha» aparecen jamás escritos en rótulos, tarjetas, bocetos, subtítulos `.ass/.srt` ni plantillas HyperFrames. En el Acto V (*«El Concilio del Exocórtex»*), la síntesis de voz de **Aurora** pronuncia «Maggasukha» únicamente en pista de audio.
   - **Honestidad radical:** toda UI proyectiva lleva etiqueta **«Visualización»** o **«En desarrollo»**; todo dato lleva fuente verificada y fecha; **0 créditos gastados en Higgsfield** sin aprobación toma por toma y cotización exacta de `@maggasukha`.
   - **Intro y sello canónicos:** piezas ≥ 60 s abren con la intro canónica intacta `escena1-v4.mp4` (29,6 s); piezas < 60 s abren con *hook* directo y cierran con sello 3,5 s + logo sonoro oficial corto (`semilla-estelar-oficial-corta.wav`).

---

## 2. Estructura multiformato por paso (`04` → `09` + `#14`)

Cada etapa desarrolla subcarpetas ordenadas por formato relativo para permitir inspección, edición abierta en herramientas de la Biblioteca e importación directa en montaje y Higgsfield:

| Etapa | Subcarpetas obligatorias y formatos relativos | Estado objetivo |
|---|---|---|
| **04 · Bocetos y Previsualización v2 (`BOC1202`)** | `escenas-3d/` (`.blend` con rig dual `CAM_16x9` + `CAM_9x16`, HDRI y modelos reales Poly Haven, siluetas/maniquíes articulados + `.json`), `storyboard-paneles/{16x9,9x16,4x5}/` (`.svg` Inkscape + `.html` HyperFrames + `.png`), `animaticas/` (`.mp4` por plano piloto + `animatica_piloto_v2_16x9.mp4` + `hoja_de_contactos_v2.png`), `traducciones-higgsfield/T01..T06/` (`keyframe_*.png`, máscara centro sagrado `.svg/.png`, `traduccion_tecnica.json`), `verificacion-directores/` | `en_revision` (3 planos piloto v2 verificados listos para aprobación de Maggasukha) |
| **05 · Referencias** | `datos/` (`.json`, `.csv`, `citas_verificadas_guion.md`), `tarjetas/{16x9,9x16,4x5}` (`.png`), `svg-editables/` (`.svg` editable Inkscape/Penpot), `rotulos/` (`.png` RGBA), `capturas/` (`.png` web primaria), `obras/` (`.jpg` CC/PD + `licencias.json`), `verificacion-directores/` | Verificado → `--entregar` (Biblioteca/Maggabox + Drive) |
| **06 · Assets** | `polyhaven/` (`inventario.{csv,json}`, `miniaturas/` + 17 HDRIs/PBR/modelos CC0 en Maggabox), `tipografias/` (`.woff2` + `LICENCIAS.md`), `audio-cama-mi-lidio/` (`.wav` 48 kHz + `.mp3` por fase + `cue_sheet_audio.json`), `voces-referencia/` (`biblia_voces_astraura.json`, `guion_fonetico_acto5_aurora.md`, guías `.wav` temporales), `paletas-y-luts/` (`tokens-trinity.css`, `.json`, `.svg`, 3 `.cube` LUT 3D), `plantillas-hyperframes/` (`.html` + `.png` RGBA `16:9`/`9:16`), `elementos-higgsfield/` (`.png` + `.svg`), `pendientes.md`, `verificacion-directores/` | Verificado → `--entregar` (Biblioteca/Maggabox + Drive) |
| **07 · Higgsfield (preparación 0 créditos)** | `tomas/T01..T06/` (`prompt.md`, `parametros.json`, `entradas/` desde 04/05/06), `contexto_fijo.json`, `tomas.csv`, `cotizacion_rutas_aprobacion.md` (cotizado vía `higgsfield generate cost`, 0 generaciones), `verificacion-directores/` | `en_revision` (propuesta toma por toma lista para palabra de Maggasukha) |
| **08 · Montaje y edición abierta** | `lineas-de-tiempo/` (`paz_master_8m51s.otio`, `.edl`, `paz_corte_5m00s.edl`, `paz_master_8m51s.kdenlive`, `paz_capsulas_9x16.json`), `subtitulos-seguros/` (`subtitulos_marca_plantilla.ass`, `.srt` con 0 nombres Acto V), `guiones-ffmpeg/` (`conformar_master_y_capsulas.sh` −14 LUFS / −1.0 dBTP + LUT `.cube`), `verificacion-directores/` | `en_revision` (arranque técnico listo para bloques y Picture Lock) |
| **09 · Publicación y difusión** | `carrusel-4x5/` (9 láminas `.svg` + `.png` 1080×1350), `hilo-editorial/` (`hilo_9_entregas.md`, `metadatos_accesibilidad.json`), `verificacion-directores/` | `en_revision` (empaquetado editorial listo; 0 envíos externos) |
| **#14 · Identidad audiovisual (`IDA1201`)** | `01/` verificado + `paquete-identidad-sincronizado/` (`tokens_video_14.json`, `zonas_seguras_16x9_9x16.svg`) enlazado con `#03` | `01` verificado → `--entregar` |

---

## 3. Puerta de verificación de nombres en entregas (`sin_nombres_entrega`)

`taller_produccion.py` mantiene íntegro `sin_nombres(texto)` y añade `sin_nombres_entrega(ruta_relativa, texto)`:
- Nunca tolera apellidos o nombre civil (`NOMBRES_CIVILES_PROHIBIDOS`) en ningún archivo.
- Exige ausencia total de `"maggasukha"` y nombres civiles en todo activo visual/en pantalla (`.html`, `.svg`, `.ass`, `.srt`, tarjetas, rótulos, paneles, carruseles, escenas 3D).
- Permite exclusivamente identificadores técnicos de ruta/cuenta (`capas_privadas/maggasukha`, `@maggasukha`) y la especificación de voz hablada de Aurora en Acto V dentro de manifiestos técnicos e índices (`LEEME.md`, `manifiesto.json`, `pendientes.md`, `voces-referencia/*`, `prompt.md`, `parametros.json`).

---

## 4. Puente de herramientas abiertas de la Biblioteca hacia StarSeed OS (`cola-diseno-paz-1202.json`)

Todo código de producto en `src/` se integra exclusivamente mediante cola fuente persistente del enjambre (`starseed_memory_root/olas/cola-diseno-paz-1202.json`, evitando `cola-auto-*` que expiran como huérfanas):
- **Canal de diseño MetaGenesis (`MGD1202A2`, `MGD1202B2`):** visualización y descarga directa de adjuntos multiformato (`SVG`, `PNG`, `MP4`, `WAV`, `OTIO`, `BLEND`, `CUBE`, `HTML`, `JSON`, `MD`) con enlace primario a Biblioteca (Maggabox) y respaldo Drive.
- **Puente creativo abierto (`DSP1202A` → `DSP1202B..F`):** conecta las herramientas abiertas reales de `CATALOGO_PROTOMOLECULA`, `OSS_SERVICES` y `packages.ts` (`Inkscape`, `Penpot`, `Krita`, `tldraw`, `Excalidraw`, `Blender`, `Kdenlive`, `Olive`, `Natron`, `OpenTimelineIO`, `HyperFrames`, `FFmpeg`, `Audacity`) con las seis superficies vivas del OS:
  1. **MetaGenesis y Genesis** (`DSP1202B`)
  2. **PoliGenesis** (`DSP1202C`)
  3. **Protomolécula** (`DSP1202D`)
  4. **Lienzo Universal de Creación (`PublicationComposer` / `Canvas2DEditor`)** (`DSP1202E`)
  5. **Pizarras colaborativas** (`DSP1202F`)

  Son **seis superficies en cinco tareas**: MetaGenesis y Genesis son dos superficies distintas que comparten la tarea `DSP1202B`. `DSP1202A` es el puente común y no es una superficie.

---

## 5. Reaplicación de la cuarentena `20261202-180946` (`REAPLICAR-20261202-181000-d1-d3` · 2026-12-19)

- **Qué pasó:** el 02-12 a las 18:09 este documento quedó en main sin commit más de 15 min y se apartó a `~/.starseed/cuarentena/20261202-180946`. Dos horas después (02-12 20:12) entró en main con el commit `35a3197086` (PAZ1202), junto con `sin_nombres_entrega` en `scripts/puente/taller_produccion.py` y sus pruebas.
- **Qué se comprobó:** `sin_nombres(texto)` (línea 78), `sin_nombres_entrega(ruta_relativa, texto)` (línea 84) y `NOMBRES_CIVILES_PROHIBIDOS` (línea 68) existen en `taller_produccion.py`, tal como describe el §3. Las cinco tareas `DSP1202B..F` del §4 cuadran con sus seis superficies.
- **Qué no se hizo:** no se aplicó el parche de la cuarentena. La carpeta está fuera del worktree y el agente no la puede leer. Además, commits posteriores cambiaron los archivos, así que el reaplicador seguro lo bloquearía como «sustituido por un commit posterior». Forzarlo devolvería el documento a un estado anterior.
- **Único cambio:** la aclaración del recuento de superficies y esta nota. El comportamiento no cambia.
- **Cómo verificarlo:** `python3 -m pytest -q scripts/puente/test_taller_produccion.py` (la puerta de nombres del §3). La sesión de esta tarea no tenía permiso para correr Python: lo corren las puertas del enjambre.
