import type { SkillCapability } from "@/ai/astraura/skills";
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
