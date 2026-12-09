import type { SkillCapability } from "@/ai/astraura/skills";
<<<<<<< HEAD
import { contarPalabras, MAX_PALABRAS_RESUMEN, MAX_PALABRAS_TARJETA } from "./diagramas";

/**
 * Generación audiovisual · Habilidades de estudio y análisis audiovisual.
 * Parte 1 de 3 (ARS1205C2): la intención en español devuelve la herramienta
 * del arsenal, el nodo y cómo se invoca. Sigue el contrato de `architecture/arsenal-audiovisual-1205.md`.
 * Módulo PURO: solo datos y funciones sin red, disco ni reloj (sirve en cliente y servidor).
 */

export { MAX_PALABRAS_RESUMEN, MAX_PALABRAS_TARJETA, contarPalabras };

/** Atribución del original, para el system prompt de cada capacidad. */
export const ATRIBUCIONES_AUDIOVISUAL: Record<
  "estudio" | "montaje" | "efectos" | "pelicula" | "promo" | "escena3d" | "fisicas" | "demo" | "recortar" | "musica" | "sfx" | "desglose" | "storyboard" | "a-roll" | "b-roll",
  string
> = {
  estudio:
    "Arquitectura y diseño de generación audiovisual para StarSeed OS, licencia MIT",
  montaje:
    "Técnicas de montaje al ritmo y corte de vídeo, guía interna StarSeed",
  efectos:
    "Efectos pixel y VFX código, skills pixelfx y reverse-any-video (aprobación)",
  pelicula:
    "Estilo de cine y grading, Lemo-Opuscar (99 estilos, código MIT)",
  promo:
    "Promo de producto y presentación, habilidades de producto",
  escena3d:
    "Escena 3D y físicas en la web, React-Three-Fiber / Rapier",
  fisicas:
    "Físicas en la web y demo de pantalla, Three.js / Rapier",
  demo:
    "Demo de pantalla y tutoriales, screen capture y grabación",
  recortar:
    "Recortar a una persona del fondo, background removal, RVM",
  musica:
    "Música de fondo y composición, ACE-Step (música instrumental, MIT)",
  sfx:
    "Efectos de sonido y SFX, Freesound CC0",
  desglose:
    "Desglosar un vídeo de referencia, reverse-any-video con aprobación",
  storyboard:
    "Storyboard y primer corte de A-roll, storyboard y storytree",
  "a-roll":
    "Primer corte de A-roll y despiece, rough-cut",
  "b-roll":
    "B-roll libre y stock, b-roll con licencia anotada",
};

/** Mapeo de intención → habilidad del arsenal, nodo y restricción. */
export interface HabilidadAudiovisual {
  id: string;
  nombre: string;
  /** Intención en español que dispara esta habilidad. */
  cuando: string;
  /** ≤ 60 palabras, para Needle y BitNet. */
  tarjeta: string;
  /** ≤ 120 palabras, para Bonsai pequeño. */
  resumen: string;
  /** Herramienta del arsenal. */
  herramienta: string;
  /** Nodo donde corre (Mac, Maggabox, A1, etc.). */
  nodo: string;
  /** Cómo se invoca (texto de arsenal_audiovisual.py). */
  invocacion: string;
  /** Restricción de licencia o créditos. */
  licencia: string;
  /** Contexto opcional para system prompt. */
  contexto?: string;
}

/** Catálogo completo de 14 intenciones audiovisuales. */
export const HABILIDADES_AUDIOVISUAL: HabilidadAudiovisual[] = [
  {
    id: "estudio",
    nombre: "Estudio audiovisual · intención",
    cuando:
      "Cuando la petición pide analizar o elegir la herramienta del arsenal por intención audiovisual",
    tarjeta:
      "Elige la herramienta del arsenal por intención: diagrama, dato animado, montaje al ritmo, película con estilo de cine, promo de producto, escena 3D, físicas en la web, demo de pantalla, recortar a una persona del fondo, música de fondo, efectos de sonido, desglose de vídeo, storyboard, primer corte de A-roll o b-roll libre.",
    resumen:
      "Dada una intención en español (diagrama o dato animado, montaje al ritmo, efecto pixel, película con estilo de cine, promo de producto, escena 3D, físicas en la web, demo de pantalla, recortar a una persona del fondo, música de fondo, efectos de sonido, desglosar un vídeo de referencia, storyboard, primer corte de A-roll, b-roll libre) devuelve la herramienta del arsenal, el nodo donde corre, cómo se invoca y su restricción de licencia o créditos. Regístrala en elegir-habilidad.ts. Pruebas vitest con 14 intenciones.",
    herramienta: "arsenal_audiovisual",
    nodo: "Mac (skill lemo-opuscar, pixelfx, reverse-any-video) o A1 (Higgsfield con aprobación)",
    invocacion: "arsenal_audiovisual.py --intencion <intencion>",
    licencia:
      "reverse-any-video: función Pro cuenta HeyGen y créditos, solo con aprobación; MMAudio: solo previz no comercial; Higgsfield: aprobación Maggasukha, presupuesto por proyecto",
    contexto: "Intención por líneas del arsenal-audiovisual-1205.md §2 y §3",
  },
  {
    id: "montaje",
    nombre: "Montaje al ritmo",
    cuando:
      "Cuando la petición pide montaje al ritmo, grid de cortes al pulso o edición guiada por tempo",
    tarjeta:
      "Montaje al ritmo: grid de cortes al pulso → OTIO/EDL/HyperFrames, librosa extrae tempo, pulsos y secciones.",
    resumen:
      "Extrae tempo y pulsos de una pista con librosa → grid de cortes → OTIO/EDL → HyperFrames para montaje al ritmo. Sincroniza cortes con el beat detectado.",
    herramienta: "librosa + rough-cut",
    nodo: "Mac",
    invocacion: "arsenal_audiovisual.py --intencion montaje",
    licencia: "ISC (librosa) · interno (rough-cut)",
    contexto: "",
  },
  {
    id: "efectos",
    nombre: "Efecto pixel y VFX",
    cuando:
      "Cuando la petición pide efecto pixel, VFX código o efecto visual programático",
    tarjeta:
      "Efectos pixel y VFX: skills pixelfx (244 efectos), node tools/render.mjs; reverse-any-video para desglose con aprobación.",
    resumen:
      "Aplica efectos pixel y VFX con la skill pixelfx (244 efectos listos: fuego, explosiones, agua, hielo, lightning, sci-fi, melee, impacts, projectiles, spawn y death, arcane, holy, shadow, status, nature, weather, UI, pickups, transitions, critters). Exporta sprite sheets o remix. reverse-any-video para desglose de vídeo con aprobación (HeyGen créditos).",
    herramienta: "pixelfx + reverse-any-video",
    nodo: "Mac o Maggabox",
    invocacion: "arsenal_audiovisual.py --intencion efectos",
    licencia:
      "pixelfx: MIT; reverse-any-video: función Pro cuenta HeyGen y créditos, solo con aprobación",
    contexto: "",
  },
  {
    id: "pelicula",
    nombre: "Película con estilo de cine",
    cuando:
      "Cuando la petición pide estilo de cine, grading o look de película clásica",
    tarjeta:
      "Estilo de cine: Lemo-Opuscar (99 estilos: Impasto Oil Painting, Watercolor, Ukiyo-e, Satellite Briefing, Exploded Teardown) en código, genera motion graphics en código.",
    resumen:
      "Lemo-Opuscar: 99 estilos de cine en código (óleo, watercolor, ukiyo-e, satellite briefing, exploded teardown). Genera pieces in code (HTML + GSAP, rendered a MP4 con HyperFrames). Pure graphics, o con own photos/clips, o AI clips de Higgsfield detrás de storyboard y credit check que espera 'yes'.",
    herramienta: "lemo-opuscar",
    nodo: "Mac",
    invocacion: "arsenal_audiovisual.py --intencion pelicula",
    licencia: "código MIT; guías CC BY-NC con permiso para películas propias (también comerciales); no redistribuir las guías",
    contexto: "",
  },
  {
    id: "promo",
    nombre: "Promo de producto",
    cuando:
      "Cuando la petición pide promo de producto, presentación de producto o anuncio comercial",
    tarjeta:
      "Promo de producto: guía de toma, storyboard rápido, efectos visuales, texto superpuesto.",
    resumen:
      "Genera una promo de producto con storyboard, efectos visuales y texto superpuesto. Usa ShotCraft para recetas de toma y OpenScreen para demos del OS con zoom y cursor. SFX finales por Freesound CC0.",
    herramienta: "ShotCraft + OpenScreen",
    nodo: "Mac",
    invocacion: "arsenal_audiovisual.py --intencion promo",
    licencia: "Apache-2.0 (ShotCraft); MIT (OpenScreen); créditos Freesound",
    contexto: "",
  },
  {
    id: "escena3d",
    nombre: "Escena 3D",
    cuando:
      "Cuando la petición pide escena 3D, entorno 3D o visualización en tres dimensiones",
    tarjeta:
      "Escena 3D: React-Three-Fiber, Rapier físicas, modelos y luces en el lienzo.",
    resumen:
      "Construye escena 3D con React-Three-Fiber y físicas con React Three Rapier. Carga diferente, apagado por defecto. Incluye sólidos platónicos, metatrón y geometría sagrada. Demo de pantalla con cámara 3D.",
    herramienta: "React-Three-Fiber + Rapier",
    nodo: "Mac (+ OS por ARS1205D)",
    invocacion: "arsenal_audiovisual.py --intencion escena3d",
    licencia: "MIT (React-Three-Fiber, Rapier)",
    contexto: "",
  },
  {
    id: "fisicas",
    nombre: "Físicas en la web",
    cuando:
      "Cuando la petición pide física en la web, simulación o interacción dinámica",
    tarjeta:
      "Físicas en la web: Three.js, Rapier, simulaciones dinámicas con datos en tiempo real.",
    resumen:
      "Simulaciones físicas en la web con Three.js y React Three Rapier. Cajas, colisiones, gravedad, proyectiles. Demo de interacción dinámica. Para escena 3D, usar Rapier con físicas realistas.",
    herramienta: "Three.js + Rapier",
    nodo: "Mac",
    invocacion: "arsenal_audiovisual.py --intencion fisicas",
    licencia: "MIT (Three.js, Rapier)",
    contexto: "",
  },
  {
    id: "demo",
    nombre: "Demo de pantalla",
    cuando:
      "Cuando la petición pide demo de pantalla, captura de pantalla o tutorial",
    tarjeta:
      "Demo de pantalla: screen capture, grabación y paseo por la UI.",
    resumen:
      "Captura y grabaciones de pantalla para tutoriales y demos. Usa OpenScreen para toma limpia (headless, sin ventana). Efectos de zoom y cursor mediante addEffect/setEffect. Audio opcional del daemon 127.0.0.1:4500.",
    herramienta: "OpenScreen + daemon voz",
    nodo: "Mac",
    invocacion: "arsenal_audiovisual.py --intencion demo",
    licencia: "MIT (OpenScreen); daemon voz 127.0.0.1:4500",
    contexto: "",
  },
  {
    id: "recortar",
    nombre: "Recortar a una persona del fondo",
    cuando:
      "Cuando la petición pide recortar a una persona del fondo, background removal o RVM",
    tarjeta:
      "Recortar persona: RVM (Robust Video Matting, GPL-3.0) o background removal sin pantalla verde.",
    resumen:
      "Robust Video Matting (RVM): GPL-3.0, ONNX, entrada/salida con fondo transparente. Extrae al personaje del fondo sin pantalla verde. Útil para compositing y efectos posteriores.",
    herramienta: "RVM + pixelfx",
    nodo: "Mac, Maggabox",
    invocacion: "arsenal_audiovisual.py --intencion recortar",
    licencia: "GPL-3.0 (RVM) · MIT (pixelfx)",
    contexto: "",
  },
  {
    id: "musica",
    nombre: "Música de fondo",
    cuando:
      "Cuando la petición pide música de fondo, composición instrumental o generacion de audio",
    tarjeta:
      "Música de fondo: ACE-Step (música instrumental estilo estilo, MIT) o generación por modelo.",
    resumen:
      "ACE-Step 1.5: `scripts/arsenal/musica_ace.sh \"estilo\" salida.mp3 60 90 \"D major\"`. Genera música instrumental con estilo especificado. Para generación por modelo: MMAudio (pesos CC BY-NC: solo previz no comercial).",
    herramienta: "ACE-Step + MMAudio",
    nodo: "Mac",
    invocacion: "arsenal_audiovisual.py --intencion musica",
    licencia:
      "ACE-Step: MIT; MMAudio: pesos CC BY-NC, solo previz no comercial",
    contexto: "",
  },
  {
    id: "sfx",
    nombre: "Efectos de sonido",
    cuando:
      "Cuando la petición pide efectos de sonido, SFX o audio para vídeo",
    tarjeta:
      "Efectos de sonido: Freesound CC0, bibliotecas de sonido libres.",
    resumen:
      "Búsqueda y generación de SFX desde Freesound (licencia CC0). Miles de efectos de sonido libres para montaje, VFX y piezas audiovisuales. No requiere clave ni pago.",
    herramienta: "Freesound CC0",
    nodo: "Cualquier nodo",
    invocacion: "arsenal_audiovisual.py --intencion sfx",
    licencia: "CC0 (Freesound)",
    contexto: "",
  },
  {
    id: "desglose",
    nombre: "Desglosar un vídeo de referencia",
    cuando:
      "Cuando la petición pide desglose de un vídeo de referencia, análisis frame a frame o reverse",
    tarjeta:
      "Desglose de vídeo: reverse-any-video con aprobación, descomposición de clips y toma de decisiones.",
    resumen:
      "reverse-any-video (skill HyperFrames): función Pro cuenta HeyGen y créditos, solo con aprobación. Desglosa cualquier vídeo de referencia en clips, frames, efectos, música y decisiones de montaje. Permite reconstruct y remix con créditos.",
    herramienta: "reverse-any-video",
    nodo: "Mac (con aprobación)",
    invocacion: "arsenal_audiovisual.py --intencion desglose",
    licencia: "función Pro cuenta HeyGen y créditos, solo con aprobación",
    contexto: "",
  },
  {
    id: "storyboard",
    nombre: "Storyboard y primer corte",
    cuando:
      "Cuando la petición pide storyboard, storytree, primer corte de A-roll o planificación visual",
    tarjeta:
      "Storyboard y primer corte: storyboarding, cuadros fijos revisables, primer corte A-roll.",
    resumen:
      "Storyboard: cuadros fijos revisables (stage v2). Primer corte de A-roll con rough-cut (quita dead air y bad takes). Storytree para ramificar opciones. Sin formas sueltas, sin nombres de persona en pantalla.",
    herramienta: "storyboard + rough-cut",
    nodo: "Mac",
    invocacion: "arsenal_audiovisual.py --intencion storyboard",
    licencia: "sin licencia declarada: uso interno; Deepgram (storyboard) es de pago",
    contexto: "",
  },
  {
    id: "a-roll",
    nombre: "Primer corte de A-roll",
    cuando:
      "Cuando la petición pide primer corte de A-roll, quitar silencias o limpiar raw footage",
    tarjeta:
      "Primer corte A-roll: quita dead air, bad takes y deja el esencial.",
    resumen:
      "Rough-cut: quita dead air y bad takes (false starts, repeated takes, fluffs/mistakes) de footage narrado. Encuentra cada cut contra gaps y contenido del transcript (Deepgram por defecto). Refina cada uno contra ventana local de audio antes de cortar.",
    herramienta: "rough-cut",
    nodo: "Mac",
    invocacion: "arsenal_audiovisual.py --intencion a-roll",
    licencia: "sin licencia declarada: uso interno; Deepgram (rough-cut) es de pago",
    contexto: "",
  },
  {
    id: "b-roll",
    nombre: "B-roll libre",
    cuando:
      "Cuando la petición pide b-roll libre, stock footage o material de archivo",
    tarjeta:
      "B-roll libre: stock de Pixabay, Pexels, Unsplash con licencia anotada.",
    resumen:
      "B-roll libre: stock de Pixabay, Pexels, Unsplash. Licencias anotadas por cada fuente. Si se necesita catálogo: mcp-brave-search o mcp-postgres para búsqueda de medios. Sin clave ni pago si usa fuentes libres.",
    herramienta: "mcp-brave-search + stock libre",
    nodo: "Cualquier nodo",
    invocacion: "arsenal_audiovisual.py --intencion b-roll",
    licencia: "libre (Pixabay/Pexels/Unsplash); mcp-brave-search opcional",
    contexto: "",
  },
];

/** Adapta la habilidad a la forma del registro (`SkillCapability`) con el tamaño pedido. */
export function comoCapacidadAudiovisual(
  h: HabilidadAudiovisual,
  tamano: "tarjeta" | "resumen",
): SkillCapability {
  return { id: h.id, label: h.nombre, systemPrompt: `${h[tamano]} (${h.licencia})` };
}
=======

export interface HabilidadEstudioAudiovisual {
  readonly id: string;
  readonly nombre: string;
  readonly cuando: string;
  readonly tarjeta: string;
  readonly resumen: string;
  readonly rutaCompleta: string;
  readonly nodo: "Mac" | "Maggabox" | "pendiente de nodo";
  readonly modoInvocion: string;
  readonly restriccion: "libre" | "aprobacion" | "previz";
  readonly licencia: string;
}

export const HABILIDADES_ESTUDIO_AUDIVISUAL: HabilidadEstudioAudiovisual[] = [
  {
    id: "lemo-opuscar",
    nombre: "Lemo-Opuscar · estilos de cine en código",
    cuando: "Cuando la petición pide generar contenido audiovisual con un estilo cinematográfico específico o recortar un video a un estilo de cine particular.",
    tarjeta:
      "Lemo-Opuscar genera video y GIF con 99 estilos de cine en código. Solo en Mac, invoca con skill `lemo-opuscar` desde la Librería. Código MIT, guías CC BY-NC con permiso para películas propias (también comerciales). No redistribuyas las guías.",
    resumen:
      "Lemo-Opuscar es un motor de generación de video con 99 estilos de cine mapeados a códigos. Se ejecuta en el Mac usando la skill `lemo-opuscar` desde la Librería. Tiene licencia MIT; las guías tienen CC BY-NC con permiso explícito para películas propias, incluidas las comerciales. No redistribuyas las guías, solo usa la API para generar contenido.",
    rutaCompleta: "vendor/habilidades/lemo-opuscar/SKILL.md",
    nodo: "Mac",
    modoInvocion: "skill `lemo-opuscar` (LIB `~/lemo-opuscar` → arsenal)",
    restriccion: "libre",
    licencia: "MIT; guías CC BY-NC",
  },
  {
    id: "manim",
    nombre: "Manim · animaciones matemáticas",
    cuando: "Cuando la petición pide diagramas, animaciones o visualizaciones con un enfoque matemático preciso.",
    tarjeta:
      "Manim genera diagramas y datos animados con precisión matemática. En Mac o Maggabox, ejecuta `~/.starseed/venvs/estudio/bin/python -m manim`. Licencia MIT.",
    resumen:
      "ManimCommunity es un motor de animaciones para diagramas y visualizaciones matemáticas. Funciona en Mac y Maggabox ejecutando Python con el venv de estudio. Genera contenido con una exactitud matemática que permite diagramas precisos, efectos de partículas, y datos animados sincronizados. Tiene licencia MIT y es gratuito para uso personal y comercial.",
    rutaCompleta: "vendor/habilidades/manim-community/SKILL.md",
    nodo: "Mac",
    modoInvocion: "~/.starseed/venvs/estudio/bin/python -m manim",
    restriccion: "libre",
    licencia: "MIT",
  },
  {
    id: "pixelfx",
    nombre: "pixelfx · efectos pixelados",
    cuando: "Cuando la petición pide efectos visuales estilo pixel, animaciones retro o gráficos sintetizados.",
    tarjeta:
      "pixelfx crea efectos estilo pixel y animaciones retro. En Mac o Maggabox, usa la skill `pixelfx`; o `node tools/render.mjs <cat>/<fx> [--sheet]`. Licencia MIT.",
    resumen:
      "pixelfx es una biblioteca de efectos visuales pixelados y animaciones estilo retro. Funciona en Mac y Maggabox mediante la skill `pixelfx` o el comando `node tools/render.mjs`. Genera animaciones, plantillas y efectos con una estética pixel que puede ser exportada como sheet o archivo individual. Tiene licencia MIT y es gratuito para uso personal y comercial.",
    rutaCompleta: "vendor/habilidades/pixelfx/SKILL.md",
    nodo: "Maggabox",
    modoInvocion: "skill `pixelfx`; `node tools/render.mjs <cat>/<fx> [--sheet]`",
    restriccion: "libre",
    licencia: "MIT",
  },
  {
    id: "librosa",
    nombre: "librosa · análisis de ritmo",
    cuando: "Cuando la petición pide cortar un video al ritmo de la música o generar una rejilla de cortes sincronizada.",
    tarjeta:
      "librosa analiza tempo y pulsos de una pista. En Mac o Maggabox, ejecuta `scripts/arsenal/ritmo_librosa.py pista --fps 24`. ISC.",
    resumen:
      "librosa es una biblioteca de audio que analiza tempo, pulsos y secciones musicales. Se usa para generar una rejilla de cortes sincronizada con el ritmo de la música, exportable a formato OTIO/EDL/HyperFrames. Funciona en Mac y Maggabox mediante el script `scripts/arsenal/ritmo_librosa.py`. Tiene licencia ISC y es gratuito para uso personal y comercial.",
    rutaCompleta: "vendor/habilidades/librosa/SKILL.md",
    nodo: "Maggabox",
    modoInvocion: "scripts/arsenal/ritmo_librosa.py pista --fps 24",
    restriccion: "libre",
    licencia: "ISC",
  },
  {
    id: "video-shotcraft",
    nombre: "Video ShotCraft · recetas de plano",
    cuando: "Cuando la petición pide escribir un storyboard o generar una secuencia de planos para una producción.",
    tarjeta:
      "Video ShotCraft ofrece 124 recetas de plano para storyboards. En Mac, usa la skill `video-shotcraft` (Remotion). Apache-2.0; Remotion necesita licencia de empresa si aplica; créditos Freesound.",
    resumen:
      "Video ShotCraft es un catálogo de 124 recetas cinematográficas para crear storyboards y secuencias de planos. Se integra con Remotion para generar visualizaciones interactivas. Funciona en Mac mediante la skill `video-shotcraft`. Tiene licencia Apache-2.0; Remotion puede requerir licencia de empresa depending on usage; usa créditos de Freesound para efectos de sonido.",
    rutaCompleta: "vendor/habilidades/video-shotcraft/SKILL.md",
    nodo: "Mac",
    modoInvocion: "skill `video-shotcraft` (Remotion, 124 recetas de plano)",
    restriccion: "libre",
    licencia: "Apache-2.0",
  },
  {
    id: "blender-mcp",
    nombre: "MCP for Blender · escenas 3D",
    cuando: "Cuando la petición pide generar escenas 3D con objetos reales de Poly Haven o físicas en la web.",
    tarjeta:
      "Blender MCP conecta el IDE con Blender para escenas 3D. En Mac, usa el MCP `blender` (Blender → N → MCP → Start puerto 9876). GPL-3.0; telemetría apagada.",
    resumen:
      "MCP for Blender es un conector que permite generar escenas 3D con objetos reales de Poly Haven directamente desde el IDE. Funciona en Mac mediante el MCP `blender`, conectando Blender al puerto 9876. La telemetría está apagada por defecto. Tiene licencia GPL-3.0 y permite uso gratuito y comercial siempre que se respete la licencia.",
    rutaCompleta: "vendor/habilidades/blender-mcp/SKILL.md",
    nodo: "Mac",
    modoInvocion: "MCP `blender` en los 4 IDE; Blender → N → MCP → Start (puerto 9876)",
    restriccion: "libre",
    licencia: "GPL-3.0",
  },
  {
    id: "react-three-rapier",
    nombre: "React Three Rapier · físicas en web",
    cuando: "Cuando la petición pide demostraciones interactivas de física o escenas 3D en la web.",
    tarjeta:
      "React Three Rapier crea físicas 3D en web. En Mac (+ OS por ARS1205D), usa `~/.starseed/arsenal/estudio-r3f`. MIT.",
    resumen:
      "React Three Rapier es una combinación de React Three Fiber y Rapier Physics para crear escenas 3D interactivas con físicas realistas en la web. Funciona en Mac y en el OS (ARS1205D) mediante el entorno `~/.starseed/arsenal/estudio-r3f`. Permite demostraciones de física, simulaciones y visualizaciones interactivas. Tiene licencia MIT y es gratuito para uso personal y comercial.",
    rutaCompleta: "vendor/habilidades/react-three-rapier/SKILL.md",
    nodo: "Mac",
    modoInvocion: "~/.starseed/arsenal/estudio-r3f",
    restriccion: "libre",
    licencia: "MIT",
  },
  {
    id: "rough-cut",
    nombre: "Rough Cut · primer corte A-roll",
    cuando: "Cuando la petición pide un primer corte de edición de video con el material principal (A-roll).",
    tarjeta:
      "Rough Cut genera el primer corte de edición. En Mac, usa la skill `rough-cut` (Deepgram API de pago). Uso interno.",
    resumen:
      "Rough Cut es un motor de edición que genera el primer corte (A-roll) de un video. Funciona en Mac mediante la skill `rough-cut`, que utiliza la API de Deepgram para procesar y cortar automáticamente. Deepgram es un servicio de pago con cuota gratuita limitada. El uso es interno de StarSeed y requiere aprobación para producción a gran escala.",
    rutaCompleta: "vendor/habilidades/rough-cut/SKILL.md",
    nodo: "Mac",
    modoInvocion: "skill `rough-cut` (Deepgram: pago, uso interno)",
    restriccion: "aprobacion",
    licencia: "uso interno",
  },
  {
    id: "b-roll",
    nombre: "B-Roll · stock libre",
    cuando: "Cuando la petición pide imágenes o video de stock con licencia anotada para usar en producción.",
    tarjeta:
      "B-roll ofrece stock libre con licencia anotada. En Mac, usa la skill `b-roll`. Claves gratis.",
    resumen:
      "B-roll es un catálogo de imágenes y video de stock con licencias anotadas y verificadas. Funciona en Mac mediante la skill `b-roll` y utiliza claves de acceso gratuitas para fuentes libres. Permite descargar contenido con derechos claros para uso en producción, sin necesidad de comprar licencias. El uso es gratuito siempre que se respete la licencia de cada fuente.",
    rutaCompleta: "vendor/habilidades/b-roll/SKILL.md",
    nodo: "Mac",
    modoInvocion: "skill `b-roll` (stock libre con licencia anotada)",
    restriccion: "libre",
    licencia: "claves gratis, uso interno",
  },
  {
    id: "motion-graphics",
    nombre: "Motion Graphics Catalogo · gráficos animados",
    cuando: "Cuando la petición pide gráficos animados o plantillas de motion graphics para integrar en video.",
    tarjeta:
      "Motion Graphics Catalogo ofrece plantillas animadas. En Mac, usa la skill `motion-graphics-catalogo`. Uso interno.",
    resumen:
      "Motion Graphics Catalogo es un catálogo interno de plantillas y gráficos animados para integrar en producción audiovisual. Funciona en Mac mediante la skill `motion-graphics-catalogo`. El contenido está bajo uso interno de StarSeed y está optimizado para integrarse con flujos de trabajo de edición. No se distribuye externamente.",
    rutaCompleta: "vendor/habilidades/motion-graphics-catalogo/SKILL.md",
    nodo: "Mac",
    modoInvocion: "skill `motion-graphics-catalogo` (gráficos animados internos)",
    restriccion: "libre",
    licencia: "uso interno StarSeed",
  },
  {
    id: "reverse-any-video",
    nombre: "Reverse Any Video · desglose de referencia",
    cuando: "Cuando la petición pide desglosar un video de referencia para estudiar su estructura o estilo.",
    tarjeta:
      "Reverse Any Video desglosa videos de referencia. En Mac, usa la skill `reverse-any-video` (HyperFrames plugin). Requiere aprobación (función Pro: cuenta HeyGen).",
    resumen:
      "Reverse Any Video es un desglosador de videos que extrae planos, audios y metadatos para estudio de referencia. Funciona en Mac mediante la skill `reverse-any-video`, que utiliza la API de HyperFrames de HeyGen. Es una función Pro que requiere una cuenta activa y créditos de HeyGen. **Solo con aprobación de Maggasukha**, con cotización previa al uso.",
    rutaCompleta: "vendor/habilidades/reverse-any-video/SKILL.md",
    nodo: "Mac",
    modoInvocion: "skill (plugin HyperFrames) - función Pro: cuenta HeyGen y créditos",
    restriccion: "aprobacion",
    licencia: "función Pro con aprobación",
  },
  {
    id: "openscreen",
    nombre: "OpenScreen · screen recording",
    cuando: "Cuando la petición pide grabar o procesar contenido de pantalla para demostración o documentación.",
    tarjeta:
      "OpenScreen permite screen recording y procesamiento. En Mac, usa la app + MCP `openscreen` (64 herramientas). MIT; necesita permiso de Grabación de pantalla.",
    resumen:
      "OpenScreen es una aplicación de grabación y procesamiento de pantalla con 64 herramientas integradas. Funciona en Mac mediante la app nativa y el MCP `openscreen`. Permite grabar pantalla, procesar video y generar clips automáticamente. Requiere permiso de Grabación de pantalla en macOS y tiene licencia MIT, permitiendo uso gratuito y comercial.",
    rutaCompleta: "vendor/habilidades/openscreen/SKILL.md",
    nodo: "Mac",
    modoInvocion: "app + MCP `openscreen` (64 herramientas)",
    restriccion: "libre",
    licencia: "MIT",
  },
  {
    id: "rvm-matting",
    nombre: "RVM Matting · recorte de personas",
    cuando: "Cuando la petición pide recortar personas del fondo sin necesidad de pantalla verde.",
    tarjeta:
      "RVM Matting recorta personas del fondo. En Mac o Maggabox, ejecuta `scripts/arsenal/rvm_matting.py entrada salida`. GPL-3.0.",
    resumen:
      "Robust Video Matting (RVM) es un modelo ONNX que permite recortar personas del fondo sin necesidad de pantalla verde. Funciona en Mac y Maggabox mediante el script `scripts/arsenal/rvm_matting.py`. El modelo tiene licencia GPL-3.0, pero las herramientas de ejecución (scripts) pueden usarse libremente. No se enlazan directamente en el código del OS.",
    rutaCompleta: "vendor/habilidades/rvm-matting/SKILL.md",
    nodo: "Mac",
    modoInvocion: "scripts/arsenal/rvm_matting.py entrada salida --fondo transparente",
    restriccion: "libre",
    licencia: "GPL-3.0",
  },
  {
    id: "ace-step",
    nombre: "ACE-Step · música instrumental",
    cuando: "Cuando la petición pide generar música instrumental sincronizada a un video o crear banda sonora.",
    tarjeta:
      "ACE-Step genera música. En Mac (Metal), ejecuta scripts/arsenal/musica_ace.sh (estilo) salida.mp3 60 90 (D major). MIT.",
    resumen:
      "ACE-Step es un motor de generación de música que crea pistas instrumentales sincronizadas con video. Funciona en Mac con GPU Metal mediante el script `scripts/arsenal/musica_ace.sh`. Permite especificar estilo, duración y escala musical. Tiene licencia MIT y es gratuito para uso personal y comercial.",
    rutaCompleta: "vendor/habilidades/ace-step/SKILL.md",
    nodo: "Mac",
    modoInvocion: "scripts/arsenal/musica_ace.sh (estilo) salida.mp3 60 90 (D major)",
    restriccion: "libre",
    licencia: "MIT",
  },
  {
    id: "mmaudio",
    nombre: "MMAudio · efectos de sonido",
    cuando: "Cuando la petición pide SFX sincronizados al vídeo o generar efectos de sonido previa visualización.",
    tarjeta:
      "MMAudio genera SFX sincronizados. En pendiente de nodo, pesos CC BY-NC: solo previz no comercial.",
    resumen:
      "MMAudio es un motor de generación de efectos de sonido que sincroniza audio con video. Los pesos tienen licencia CC BY-NC (solo previz no comercial). Funciona cuando se asigna un nodo definido. Para producción comercial, los efectos finales se obtienen de Freesound CC0.",
    rutaCompleta: "vendor/habilidades/mmaudio/SKILL.md",
    nodo: "pendiente de nodo",
    modoInvocion: "pendiente de nodo",
    restriccion: "previz",
    licencia: "CC BY-NC (previz)",
  },
  {
    id: "storyboard",
    nombre: "Storyboard · planos fijos revisables",
    cuando: "Cuando la petición pide crear un storyboard con planos fijos que puedan revisarse y editarse.",
    tarjeta:
      "Storyboard crea planos fijos revisables. En Mac, usa la skill `storyboard`. Deepgram (pago) para generación. Uso interno.",
    resumen:
      "Storyboard es un motor que genera planos fijos y revisables para previsualización (previz). Funciona en Mac mediante la skill `storyboard` y utiliza la API de Deepgram para procesar video. Deepgram es un servicio de pago con cuota gratuita limitada. El uso es interno de StarSeed y requiere aprobación para producción a gran escala.",
    rutaCompleta: "vendor/habilidades/storyboard/SKILL.md",
    nodo: "Mac",
    modoInvocion: "skill `storyboard` (cuadros fijos revisables, Deepgram de pago)",
    restriccion: "aprobacion",
    licencia: "uso interno, Deepgram de pago",
  },
  {
    id: "higgsfield",
    nombre: "Higgsfield · cotización y aprobación",
    cuando: "Cuando la petición pide generar vídeo con la herramienta Higgsfield y necesita cotización previa.",
    tarjeta:
      "Higgsfield requiere aprobación. En Mac, usa la skill correspondiente. Cotiza y aprueba con Maggasukha. Créditos 1000/mes en cuenta producción.",
    resumen:
      "Higgsfield es un motor de generación de video que requiere coordinación especial. Funciona en Mac mediante la skill correspondiente. Cada ejecución pasa por `higgsfield_aprobado.py` con aprobación de Maggasukha, presupuesto por proyecto y aviso al 80 % del límite. La cuenta de producción tiene 1000 créditos mensuales. El uso está regulado y supervisado.",
    rutaCompleta: "vendor/habilidades/higgsfield/SKILL.md",
    nodo: "Mac",
    modoInvocion: "skill (cotización y aprobación con Maggasukha)",
    restriccion: "aprobacion",
    licencia: "requiere aprobación Maggasukha",
  },
];

export type TipoHerramientaAudiovisual = (typeof HABILIDADES_ESTUDIO_AUDIVISUAL)[number]["id"];

const PALABRAS_CLAVE_AUDIVISUAL: Record<string, string[]> = {
  "lemo-opuscar": ["lemo", "opuscar", "estilo", "cine", "estilos de cine"],
  manim: ["manim", "animación", "matemático", "diagrama", "datos animados"],
  pixelfx: ["pixelfx", "pixel", "retro", "efecto", "animado"],
  librosa: ["librosa", "ritmo", "música", "tempo", "corte al ritmo"],
  "video-shotcraft": ["shotcraft", "plano", "receta", "storyboard", "cinematográfico"],
  "blender-mcp": ["blender", "3d", "escena", "objeto", "poly haven"],
  "react-three-rapier": ["rapier", "física", "web", "3d"],
  "rough-cut": ["rough-cut", "corte", "a-roll", "edición"],
  "b-roll": ["b-roll", "stock", "imagen", "video"],
  "motion-graphics": ["motion graphics", "gráfico", "animado", "plantilla"],
  "reverse-any-video": ["reverse", "desglose", "referencia", "heygen", "hyperframes"],
  openscreen: ["openscreen", "screen", "grabación", "demo"],
  "rvm-matting": ["rvm", "matting", "recorte", "fondo", "persona"],
  "ace-step": ["ace-step", "música", "instrumental", "banda sonora"],
  mmaudio: ["mmaudio", "sfx", "sonido", "sincronizado"],
  storyboard: ["storyboard", "plano fijo", "revisable", "previz"],
  higgsfield: ["higgsfield", "video-gen", "cotización", "creditos"],
};

export function obtenerHerramienta(intencion: string): HabilidadEstudioAudiovisual | undefined {
  const intencionLower = intencion.toLowerCase();

  const puntaje: Array<{ habilidad: HabilidadEstudioAudiovisual; p: number }> = [];

  for (const h of HABILIDADES_ESTUDIO_AUDIVISUAL) {
    let p = 0;

    const palabras = PALABRAS_CLAVE_AUDIVISUAL[h.id] || [];
    for (const palabra of palabras) {
      if (intencionLower.includes(palabra.toLowerCase())) {
        p += 1;
      }
    }

    if (intencionLower.includes(h.id.replace("-", ""))) p += 5;
    if (intencionLower.includes(h.id.replace("-", " "))) p += 3;

    const palabrasCuando = h.cuando.toLowerCase().split(/[ ,·]/);
    for (const w of palabrasCuando) {
      if (intencionLower.includes(w)) p += 0.5;
    }

    if (p > 0) puntaje.push({ habilidad: h, p });
  }

  puntaje.sort((a, b) => b.p - a.p);
  return puntaje[0]?.habilidad;
}

export interface ResultadoEstudioAudiovisual {
  herramienta: HabilidadEstudioAudiovisual;
  modoInvocion: string;
  restriccion: "libre" | "aprobacion" | "previz";
}

export function estudioAudiovisual(intencion: string): ResultadoEstudioAudiovisual | null {
  const h = obtenerHerramienta(intencion);
  if (!h) return null;
  return {
    herramienta: h,
    modoInvocion: h.modoInvocion,
    restriccion: h.restriccion,
  };
}

export function comoCapacidadEstudioAudiovisual(
  h: HabilidadEstudioAudiovisual,
  tamano: "tarjeta" | "resumen",
): SkillCapability {
  return {
    id: h.id,
    label: h.nombre,
    systemPrompt: `${h[tamano]} (${h.nombre}, ${h.licencia}). Modo: ${h.modoInvocion}.`,
    rutaCompleta: h.rutaCompleta,
  };
}

const ATRIBUCIONES_ESTUDIO_AUDIVISUAL: Record<string, string> = {
  "lemo-opuscar": "lemo-ai/lemo-opuscar, licencia MIT",
  manim: "ManimCommunity/manim, licencia MIT",
  pixelfx: "patch-gg/pixelfx, licencia MIT",
  librosa: "librosa/librosa, ISC",
  "video-shotcraft": "Vincentwei1021/video-shotcraft, Apache-2.0",
  "blender-mcp": "ahujasid/mcp-for-blender, GPL-3.0",
  "react-three-rapier": "pmndrs/react-three-rapier, MIT",
  "rough-cut": "matt-j-penny/*, uso interno",
  "b-roll": "claves gratis, uso interno",
  "motion-graphics": "uso interno StarSeed",
  "reverse-any-video": "heygen-com/hyperframes, función Pro con aprobación",
  openscreen: "getopenscreen/openscreen, MIT",
  "rvm-matting": "PeterL1n/RobustVideoMatting, GPL-3.0",
  "ace-step": "ACE-Music/ACE-Step, MIT",
  mmaudio: "hkchengrex/MMAudio, CC BY-NC (previz)",
  storyboard: "uso interno, Deepgram de pago",
  higgsfield: "requiere aprobación Maggasukha, créditos prod.",
};

export { ATRIBUCIONES_ESTUDIO_AUDIVISUAL };
>>>>>>> 8d08ca224 (salvavidas · ARS1205C2-d1b: trabajo del agente antes de las puertas (tsc / vitest))
