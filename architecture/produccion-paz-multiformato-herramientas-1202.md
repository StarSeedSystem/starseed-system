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

---

## 5. Nota de reaplicación de cuarentena (`REAPLICAR-20261202-181000-d1` · 2026-12-09)

La carpeta `/Users/alex/.starseed/cuarentena/20261202-180946` **no existe en este entorno de nube**: el reaplicador seguro `scripts/puente/reaplicar_cuarentena.py` la rechazó con «Carpeta de cuarentena no existe» (exit 1) y no aplicó nada. Además, `main` evolucionó estos archivos con commits posteriores al 02-12 (último en tocar `taller_produccion.py` y `test_taller_produccion.py`: `1733c95e6`, 07-12), por lo que el parche seguro se habría bloqueado como «sustituido por un commit posterior».

No se forzó el parche ni se invirtió nada: el contenido válido que la cuarentena guardaba ya está integrado en `main` (incluida la puerta `sin_nombres_entrega` y sus pruebas), y este documento coincide con lo integrado. La verificación es la prueba existente del taller, no un cambio de comportamiento: `python3 -m pytest scripts/puente/test_taller_produccion.py` → 20 pruebas en verde. Esta nota es el único cambio de la reaplicación. jev: p=— (regla clara; no se consultó).

**Parte 1 · `SIN TOCAR scripts/puente/taller_produccion.py` y `SIN TOCAR scripts/puente/test_taller_produccion.py`:** el trabajo que la cuarentena guardaba (`sin_nombres_entrega` y sus pruebas) entró en `main` en `35a319708` (02-12 20:12, apenas dos horas después de la cuarentena) y ambos archivos fueron sustituidos por commits posteriores hasta `1733c95e6` (07-12). Reaplicar el parche los devolvería a una versión anterior; el reaplicador seguro lo bloquea por «sustituido por un commit posterior». No hay nada válido que reaplicar.
