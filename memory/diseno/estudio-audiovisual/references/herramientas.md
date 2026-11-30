# Mapa de herramientas del estudio

Orden de preferencia: **lo propio, local y gratis primero** (skills de este plugin, Three.js, artefactos de
Claude, la IA local de Astraura cuando la pieza se hace dentro del OS); **después los servicios con la
cuenta de Alex** (Higgsfield, Canva, Figma, LottieFiles, Icons8), siempre con su licencia aplicada y
mostrando el coste antes de gastar créditos de pago.

## 1. Qué usar para cada cosa

| Necesito | Herramienta | Dónde corre |
|---|---|---|
| Intro de canal, motion graphics, tipografía cinética, explicativo con subtítulos, render determinista a MP4 | skills `hyperframes`, `hyperframes-cli`, `motion-graphics`, `faceless-explainer`, `slideshow`, `embedded-captions` | este contenedor (Node + Chromium + ffmpeg) o el servidor A1 de StarSeed |
| Vídeo generado con IA (cinemático, cámara, personajes, efectos) | Higgsfield `generate_video` (y `models_explore` para elegir modelo); finales en **MAGI-2** desde el fotograma de Blender | nube de Higgsfield, créditos de la cuenta |
| Bocetos 3D, animática y fotogramas de inicio y fin | **Blender local** (gratis): Mac con Metal, A1 y Maggabox con Cycles CPU | nodos de la malla |
| Materiales, HDRI, texturas y escenarios | **Poly Haven** (CC0): https://polyhaven.com y su API | local / navegador |
| GPU de alquiler para un caso muy concreto | Higgsfield GPU, solo con aprobación de Maggasukha | nube de Higgsfield |
| Explicativo narrado por bloques con un estilo fijo | Higgsfield `get_explainer_presets` → `resolve_explainer_preset` | nube de Higgsfield |
| Shorts y reels listos para redes | Higgsfield `shorts_studio_create` o HyperFrames en 9:16 | nube de Higgsfield / contenedor |
| Imagen fija, fondo, cartel, portada | Higgsfield `generate_image`; Canva `generate-design`; artefacto Design | nube / claude.ai |
| Objeto 3D desde una imagen (GLB) | Higgsfield `generate_3d` | nube de Higgsfield |
| Escena 3D con cámaras y ángulos | Higgsfield `scene_builder_3d_*` (antes `get_preset_instructions` con `/3d-jutsu`) | nube de Higgsfield |
| Animación 3D de un programa del OS en la web | Three.js (MIT) en una página HTML o en HyperFrames | contenedor / navegador |
| Diagramas (arquitectura, flujo, capas, despiece axonométrico, Sankey, línea de tiempo…) | skill `diagram-design` con el perfil `starseed` (ver `diagramas-starseed.md`) | contenedor |
| Gráficas de datos animadas | `diagram-design` (barras, líneas, Sankey, mapa de calor…) o HyperFrames | contenedor |
| Fondos vivos y efectos GPU (auroras, cristal, distorsión, partículas) | skill `shaders` (npm `shaders`, MIT, siempre `disableTelemetry`) | navegador con WebGPU |
| Transiciones de interfaz en páginas animadas | skills `transitions-dev`, `transitions-polish`, `transitions-ui-generation` | contenedor |
| Animaciones Lottie de terceros | conector LottieFiles de la cuenta (OAuth de Alex; el 2026-10-19 no conectó: «state not found or expired»). Mientras no conecte: animaciones que Alex descargue con Lottie Simple License, o propias hechas en HyperFrames/WAAPI; se reproducen con `@lottiefiles/dotlottie-react` (MIT) | nube de LottieFiles / navegador |
| Iconos | conector Icons8 de la cuenta (conectado): PNG y animados GIF/APNG gratis con enlace a Icons8; SVG y Lottie con plan (100/h y 1000/día) | nube de Icons8 |
| Pantallas y flujos de referencia de apps reales | conector Mobbin de la cuenta: conectado, pero su MCP exige plan de pago (comprobado el 2026-10-19). No se usa hasta que Alex se suscriba; con plan, solo para estudiar patrones y citar su `mobbin_url` | nube de Mobbin |
| Pantallas de interfaz generadas | Stitch: en el Claude Code de la Mac con clave en `~/.starseed/stitch.env` (15 herramientas); el conector de claude.ai respondía HTTP 502 | Google |
| Voz en off y música | Higgsfield `generate_audio`, `create_voice`, `list_voices` | nube de Higgsfield |
| Doblaje y cambio de voz | Higgsfield `dubbing`, `voice_change` (solo con voces propias o con permiso) | nube de Higgsfield |
| Mejorar o adaptar un vídeo | Higgsfield `upscale_video`, `reframe`, `remove_background` | nube de Higgsfield |
| Predecir si un vídeo engancha | Higgsfield `virality_predictor` | nube de Higgsfield |
| Presentación para conferencia | artefacto **Slides** de Claude (se descarga en PPTX o PDF) | claude.ai |
| Storyboard, cartel, página de diseño, maqueta | artefacto **Design** de Claude, Canva o Figma | claude.ai / Canva / Figma |
| Guion, brief, documento para el equipo | artefacto **Docs** de Claude | claude.ai |
| Métricas de canales | artefacto **Dashboard** de Claude | claude.ai |
| Marca para todos los artefactos | artefacto **Design System «StarSeed OS»** (https://claude.ai/artifact/XGig1BviuZC1C1157GKxSL), el editable. Claude Design cierra el 14-12-2026: lo nuevo se hace siempre en Artefactos (tipos Design, Slides, Docs, Design System), nunca en claude.ai/design (ver `adn-y-tokens.md` §8) | claude.ai |
| Investigación, resumen en audio o vídeo de los fundamentos | skill `notebooklm` y los cuadernos de StarSeed en NotebookLM | Google |
| Piezas en Canva con marca | Canva `list-brand-kits`, `create-design-from-brand-template`, `export-design`, `import-claude-motion-from-url` | Canva |
| Piezas en Figma | archivos de identidad de StarSeed (claves en la memoria del proyecto); antes de `use_figma`, la skill `figma-use` | Figma |
| Textos en inglés con aire de IA | skill `slopmonster` | contenedor |

## 2. Cómo trabajar con cada una

- **HyperFrames:** antes de cualquier orden, `export HYPERFRAMES_NO_TELEMETRY=1 DO_NOT_TRACK=1`. Las
  composiciones son HTML: usa `assets/tokens.css` y las fuentes de la marca. Medido el 2026-10-18: 3 s a
  720p y 24 fps se renderizan en 5,1 s en el A1 de StarSeed y en 18,7 s en un contenedor de Claude.
- **Higgsfield:** cuenta de producción @maggasukha (Plus, 1000 créditos al mes) por la **CLI del nodo con la
  guardia**, nunca por la API de pago (`console.higgsfield.ai`) ni con `HIGGSFIELD_API_KEY`. Consulta `account
  status` y el coste (`generate cost`) antes de proponer; nada se genera sin `HIGGSFIELD_APROBACION` y el paquete
  aprobado. Enseña el coste a Maggasukha y espera su visto bueno. Las salidas admiten uso comercial; revela el
  contenido sintético cuando toque; no uses sus salidas para entrenar otros modelos. Sigue las instrucciones del
  propio conector (`get_workflow_instructions`, `get_preset_instructions`).
- **Diagram Design:** antes del primer diagrama de la sesión, instala el perfil StarSeed (ver
  `diagramas-starseed.md`).
- **Shaders:** cada componente con `disableTelemetry: true`; respaldo fijo (imagen o degradado) cuando no
  hay WebGPU; velo bajo el texto.
- **Artefactos de Claude:** si el artefacto Design System «StarSeed OS» existe, construye los Slides y los
  Design desde él para heredar colores, tipos y componentes.
- **Lo que pide a Alex:** iniciar sesión (OAuth) en LottieFiles la primera vez (Icons8 y Miro ya están
  conectados); el plan de Mobbin si quiere su MCP.

## 3. Lo que no se recomienda

- **Remotion:** licencia de código fuente disponible que exige licencia de empresa a partir de cierto
  tamaño de equipo; para vídeo se usa HyperFrames (Apache-2.0).
- **GSAP dentro del editor visual del OS:** su licencia prohíbe usarla en herramientas sin código que
  crean animaciones. Usarla dentro de un vídeo propio renderizado está permitido; el editor del OS usa
  CSS/WAAPI, Anime.js, Lottie o Three.js.
- **MCP de pago** (Mobbin, Refero, Savee, 60fps): solo si Alex se suscribe. Mobbin ya está conectado y
  responde «requires a paid plan».
- **Copiar de galerías de inspiración:** se estudia el patrón y se crea una versión propia, citando la
  referencia; nunca se copian textos, marcas, logos, capturas ni assets.

## 4. Producción audiovisual con Higgsfield (cuenta Plus · 1000 créditos al mes)

La cuenta de producción @maggasukha es Plus y tiene 1000 créditos al mes. El saldo y el gasto del mes se leen de
`~/.starseed/produccion/higgsfield/` (`cuenta.json` y el registro de gasto); el gasto real se cruza con `account
transactions`. Un paquete de proyecto (`paquete.json`) guarda la etapa, versión, estado y aprobador de cada etapa.
**Ningún agente propone gasto en Higgsfield mientras las etapas 1 a 5 no estén aprobadas;** entonces propone el
siguiente paso del flujo, que no gasta.

| Etapa | Qué sale | Dónde | Gasta |
|---|---|---|---|
| 0. Idea | Tesis, público, emoción, duración, formato | paquete › `00 Guion` | No |
| 1. Guion profesional | Guion por escenas con voz, texto y sonido | `00 Guion` (la aprobada marcada) | No |
| 2. Storyboard | Viñetas por plano y animática | `01 Storyboard` | No |
| 3. Plan de escenas | Plano, lente, movimiento, luz, paleta, duración, referencias y modelo previsto | `02 Escenas/escenas.json` + `.md` | No |
| 4. Bocetos en Blender local | `.blend`, fotogramas de inicio y fin 1920×1080, animática 3D; materiales y HDRI de Poly Haven | `03 Bocetos Blender` | No |
| 5. Referencias y assets | Imágenes, enlaces, texturas, HDRI, modelos, audio y tipografías con licencia y URL | `04 Referencias`, `05 Assets` | No |
| 6. Aprobación | Maggasukha aprueba el paquete y su presupuesto de créditos | `paquete.json` | No |
| 7. Higgsfield | Borradores 720p y planos finales (MAGI-2 por defecto) desde los fotogramas de Blender | `06 Higgsfield` (prompts, cotizaciones, aprobaciones) | **Sí, con aprobación** |
| 8. Montaje | Montaje, etalonaje por fase, mezcla y exportes 16:9 y 9:16 | `07 Montaje y finales` | No |

**Costes cotizados con `generate cost` (clip de 5 s; no gastan):**

| Modelo | Créditos | Uso |
|---|---:|---|
| **MAGI-2** `magi_2` · 1080p · audio | **12,5** (2,5/s; 30 s = 75) | Planos finales desde fotogramas de Blender |
| Seedance 2.0 Mini · 720p | 5 | Borradores de movimiento |
| Grok Video 1.5 Lite · 720p | 5 | Borradores |
| MiniMax H3 Max · 768p | 12,5 | Alternativa |
| FLUX 3 Video · 1080p | 40 | Continuación y fotogramas intermedios |
| Seedance 2.0 · 1080p | 60 | Identidad y referencias |
| Cinema Studio 3.0 · 1080p | 65 | Plano clave aprobado |
| Seedance 2.5 · 720p / 1080p | 35 / 80 | Multi-plano |
| Cinema Studio 4.0 · 1080p | 80 | Solo planos clave con motivo |

Con 1000 créditos caben ≈400 s (≈6,5 min) de planos finales MAGI-2. MAGI-2: `start_image` no se combina con
referencias; `end_image` exige `start_image`; 4–30 s; solo 1080p.

- **Elección por plano:** borrador barato (Seedance 2.0 Mini o Grok Lite, 720p, 5 créditos) solo si el movimiento
  es dudoso; el final, en MAGI-2 1080p con el fotograma de Blender como `start_image`, y `end_image` si el plano lo
  pide. Un modelo premium necesita motivo escrito en la propuesta.
- **Blender primero y gratis** (Mac con Metal, A1 y Maggabox con Cycles CPU), repartido por capacidad. **Poly Haven**
  (CC0) para materiales, HDRI y escenarios. **Las GPU de Higgsfield solo con aprobación** (horas máximas, precio por
  hora cotizado y parada automática); nunca se alquilan solas.
