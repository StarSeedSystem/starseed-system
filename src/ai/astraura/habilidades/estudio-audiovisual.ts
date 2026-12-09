import { HABILIDADES_INGENIERIA } from "./ingenieria-a";

export const MAX_PALABRAS_TARJETA = 60;
export const MAX_PALABRAS_RESUMEN = 120;

export type IntencionAudiovisual =
  | "storyboard"
  | "broll"
  | "montaje"
  | "ritmo"
  | "efecto"
  | "3d"
  | "fisicas"
  | "demo"
  | "recortar"
  | "musica"
  | "sonido"
  | "desglosar"
  | "pelicula"
  | "promo"
  | "a-roll"
  | "diagrama"
  | "lemo-opuscar"
  | "pixelfx"
  | "librosa"
  | "manim"
  | "blender-mcp"
  | "ace-step"
  | "mmaudio"
  | "rvm-matting"
  | "video-shotcraft"
  | "higgsfield"
  | "openscreen";

export interface HerramientaEstudioAudiovisual {
  herramienta: string;
  nodo: string;
  invocacion: string;
  descripcion: string;
  licencia?: "MIT" | "MIT-CC-BY-NC" | "con aprobación";
  requiere_aprobacion?: boolean;
  estado?: "activo" | "pendiente";
}

export interface HabilidadEstudioAudiovisual {
  id: string;
  nombre: string;
  cuando: string;
  tarjeta: string;
  resumen: string;
  rutaCompleta: string;
  licencia: "MIT" | "MIT-CC-BY-NC" | "con aprobación";
  autor: string;
}

export const ATRIBUCIONES_ESTUDIO_AUDITORIO: Record<
  string,
  { licencia: string; autor: string }
> = {
  lemo_opuscar: {
    licencia: "MIT",
    autor: "Lemomo AI (lemomo-ai/lemo-opuscar)",
  },
  manim: {
    licencia: "MIT",
    autor: "Manim Community (ManimCommunity/manim)",
  },
  pixelfx: {
    licencia: "MIT",
    autor: "PatchGG (patch-gg/pixelfx)",
  },
  librosa: {
    licencia: "ISC",
    autor: "Librosa (librosa/librosa)",
  },
  video_shotcraft: {
    licencia: "Apache-2.0",
    autor: "Vincent Wei (Vincentwei1021/video-shotcraft)",
  },
  blender_mcp: {
    licencia: "GPL-3.0",
    autor: "MCP for Blender (ahujasid/mcp-for-blender)",
  },
  reverse_any_video: {
    licencia: "con aprobación",
    autor: "HeyGen (heygen-com/hyperframes)",
  },
  open_screen: {
    licencia: "MIT",
    autor: "OpenScreen (getopenscreen/openscreen)",
  },
  rvm_matting: {
    licencia: "GPL-3.0",
    autor: "PeterL1n (PeterL1n/RobustVideoMatting)",
  },
  ace_step: {
    licencia: "MIT",
    autor: "ACE-Music (ACE-Music/ACE-Step)",
  },
  mmaudio: {
    licencia: "MIT-CC-BY-NC",
    autor: "HK Chen (hkchengrex/MMAudio)",
  },
  higgsfield: {
    licencia: "con aprobación",
    autor: "Higgsfield (Maggasukha, plan Plus)",
  },
  openscreen: {
    licencia: "MIT",
    autor: "OpenScreen",
  },
  lemo: {
    licencia: "MIT",
    autor: "Lemomo AI",
  },
  shots: {
    licencia: "Apache-2.0",
    autor: "Vincent Wei",
  },
  blend: {
    licencia: "GPL-3.0",
    autor: "MCP for Blender",
  },
};

export const HABILIDAD_ESTUDIO_AUDITORIO: HabilidadEstudioAudiovisual = {
  id: "estudio-audiovisual",
  nombre: "Estudio audiovisual (storyboard, vídeo, audio)",
  cuando:
    "Cuando la persona pide crear, editar o analizar contenido audiovisual: storyboard de referencia, montaje al ritmo, efecto pixel, película con estilo de cine, promo de producto, escena 3D, físicas en la web, demo de pantalla, recortar a una persona del fondo, música de fondo, efectos de sonido, desglosar un vídeo de referencia, primer corte de A-roll, b-roll libre.",
  tarjeta:
    "Dado un propósito en español, devuelve la herramienta del arsenal: el nodo donde corre, cómo invocarla (texto de arsenal_audiovisual.py) y su restricción de licencia o créditos. Herramientas gratuitas primero; reverse-any-video, higgsfield solo con aprobación de Maggasukha; MMAudio solo previz no comercial. El arsenal vive en Mac y Maggabox, con 99 estilos de cine y 124 recetas de plano.",
  resumen:
    "El estudio audiovisual del arsenal StarSeed incluye 17 herramientas principales para crear contenido multimedia. Lemo-Opuscar genera estilos de cine con 99 opciones en código (MIT); Manim crea diagramas animados; pixelfx produce efectos visuales; librosa analiza ritmo y corta al pulso para editores; Video ShotCraft ofrece 124 recetas de plano con Remotion; Blender MCP crea escenas 3D con objetos reales de Poly Haven; React Three Rapier añade físicas web; Rough Cut y B-roll proporcionan assets libres; Storyboard ayuda con bocetos fijos revisables; A-roll es el corte principal, B-roll libre el apoyo; MMAudio sincroniza SFX al vídeo (previz no comercial); RVM matting recorta personas sin pantalla verde; ACE-Step crea música instrumental; OpenScreen graba demos con zoom; y Higgsfield/Reverse Any Video requieren aprobación de Maggasukha con cotización. Todas las herramientas están en Mac; librosa y RVM también en Maggabox.",
  rutaCompleta: "architecture/arsenal-audiovisual-1205.md",
  licencia: "MIT",
  autor: "Estudio Audiovisual StarSeed",
};

export function contarPalabras(texto: string): number {
  return texto.trim().split(/\s+/).filter(Boolean).length;
}

export function tipoIntencion(intencion: IntencionAudiovisual): string {
  const mapa: Record<IntencionAudiovisual, string> = {
    storyboard: "storyboard",
    broll: "broll",
    montaje: "montaje",
    ritmo: "ritmo",
    efecto: "efecto",
    "3d": "3d",
    fisicas: "fisicas",
    demo: "demo",
    recortar: "recortar",
    musica: "musica",
    sonido: "sonido",
    desglosar: "desglosar",
    pelicula: "pelicula",
    promo: "promo",
    "a-roll": "a-roll",
    diagrama: "diagrama",
    "lemo-opuscar": "lemo-opuscar",
    pixelfx: "pixelfx",
    "librosa": "librosa",
    manim: "manim",
    "blender-mcp": "blender-mcp",
    "ace-step": "ace-step",
    mmaudio: "mmaudio",
    "rvm-matting": "rvm-matting",
    "video-shotcraft": "video-shotcraft",
    higgsfield: "higgsfield",
    openscreen: "openscreen",
  };
  return mapa[intencion] || intencion;
}

export function obtenerHerramienta(input: { intencion: IntencionAudiovisual }): HerramientaEstudioAudiovisual | null {
  const mapa: Record<IntencionAudiovisual, HerramientaEstudioAudiovisual> = {
    storyboard: {
      herramienta: "video-shotcraft",
      nodo: "Mac",
      invocacion: "skill video-shotcraft con Remotion y 124 recetas de plano",
      descripcion: "Storyboard fijos revisables con Guía de ShotCraft",
    },
    broll: {
      herramienta: "rough-cut",
      nodo: "Mac",
      invocacion: "skill b-roll con assets bajo licencia libre",
      descripcion: "B-roll libre con licencia anotada",
    },
    montaje: {
      herramienta: "librosa",
      nodo: "Mac",
      invocacion: "scripts/arsenal/ritmo_librosa.py pista --fps 24 → tempo, pulsos, cortes al ritmo",
      descripcion: "Rejilla de cortes al pulso para OTIO/EDL",
    },
    ritmo: {
      herramienta: "librosa",
      nodo: "Mac",
      invocacion: "scripts/arsenal/ritmo_librosa.py",
      descripcion: "Análisis rítmico para montaje",
    },
    efecto: {
      herramienta: "pixelfx",
      nodo: "Mac, Maggabox",
      invocacion: "node tools/render.mjs <cat>/<fx> [--sheet]",
      descripcion: "Efectos visuales por categoría",
    },
    "3d": {
      herramienta: "blender-mcp",
      nodo: "Mac",
      invocacion: "MCP blender → N → MCP → Start (puerto 9876)",
      descripcion: "Escenas 3D con objetos reales de Poly Haven",
    },
    fisicas: {
      herramienta: "react-three-rapier",
      nodo: "Mac (+ OS por ARS1205D)",
      invocacion: "~/.starseed/arsenal/estudio-r3f",
      descripcion: "Físicas web con Rapier",
    },
    demo: {
      herramienta: "openscreen",
      nodo: "Mac",
      invocacion: "app + MCP openscreen (64 herramientas) + skills openscreen-*",
      descripcion: "Grabación de pantalla con zoom y cursor",
    },
    recortar: {
      herramienta: "rvm-matting",
      nodo: "Mac",
      invocacion: "scripts/arsenal/rvm_matting.py entrada salida --fondo transparente",
      descripcion: "Recorte de personas sin pantalla verde (ONNX)",
      licencia: "GPL-3.0",
    },
    musica: {
      herramienta: "ace-step",
      nodo: "Mac (Metal)",
      invocacion: "scripts/arsenal/musica_ace.sh \"estilo\" salida.mp3 60 90 \"D major\"",
      descripcion: "Música instrumental sincronizada al vídeo",
      licencia: "MIT",
    },
    sonido: {
      herramienta: "mmaudio",
      nodo: "pendiente de nodo",
      invocacion: "SFX sincronizados al vídeo (previz no comercial)",
      descripcion: "Efectos de sonido sincronizados",
      licencia: "CC-BY-NC (solo previz no comercial)",
    },
    desglosar: {
      herramienta: "video-shotcraft",
      nodo: "Mac",
      invocacion: "skill video-shotcraft → desglose de vídeo de referencia",
      descripcion: "Desglose de plano con ShotCraft",
    },
    pelicula: {
      herramienta: "lemo-opuscar",
      nodo: "Mac",
      invocacion: "skill lemo-opuscar con 99 estilos de cine en código",
      descripcion: "Película con estilo de cine (MIT)",
      licencia: "MIT",
    },
    promo: {
      herramienta: "lemo-opuscar",
      nodo: "Mac",
      invocacion: "skill lemo-opuscar con 99 estilos de cine",
      descripcion: "Promo de producto con estilo",
      licencia: "MIT",
    },
    "a-roll": {
      herramienta: "rough-cut",
      nodo: "Mac",
      invocacion: "skill rough-cut para A-roll principal",
      descripcion: "Primer corte principal",
    },
    diagrama: {
      herramienta: "manim",
      nodo: "Mac",
      invocacion: "~/.starseed/venvs/estudio/bin/python -m manim escena.py",
      descripcion: "Diagramas y datos animados",
      licencia: "MIT",
    },
    "lemo-opuscar": {
      herramienta: "lemo-opuscar",
      nodo: "Mac",
      invocacion: "skill lemo-opuscar",
      descripcion: "99 estilos de cine en código",
      licencia: "MIT",
    },
    pixelfx: {
      herramienta: "pixelfx",
      nodo: "Mac, Maggabox",
      invocacion: "node tools/render.mjs <cat>/<fx>",
      descripcion: "Efectos visuales",
      licencia: "MIT",
    },
    librosa: {
      herramienta: "librosa",
      nodo: "Mac, Maggabox",
      invocacion: "scripts/arsenal/ritmo_librosa.py pista --fps 24",
      descripcion: "Análisis rítmico",
      licencia: "ISC",
    },
    manim: {
      herramienta: "manim",
      nodo: "Mac",
      invocacion: "~/.starseed/venvs/estudio/bin/python -m manim escena.py",
      descripcion: "Diagramas animados",
      licencia: "MIT",
    },
    "blender-mcp": {
      herramienta: "blender-mcp",
      nodo: "Mac",
      invocacion: "MCP blender",
      descripcion: "Escenas 3D",
      licencia: "GPL-3.0",
    },
    "ace-step": {
      herramienta: "ace-step",
      nodo: "Mac (Metal)",
      invocacion: "scripts/arsenal/musica_ace.sh \"estilo\" salida.mp3 60 90 \"D major\"",
      descripcion: "Música instrumental",
      licencia: "MIT",
    },
    mmaudio: {
      herramienta: "mmaudio",
      nodo: "pendiente de nodo",
      invocacion: "SFX sincronizados al vídeo",
      descripcion: "Efectos de sonido",
      licencia: "MIT-CC-BY-NC",
    },
    "rvm-matting": {
      herramienta: "rvm-matting",
      nodo: "Mac",
      invocacion: "scripts/arsenal/rvm_matting.py entrada salida",
      descripcion: "Recorte de fondo",
      licencia: "GPL-3.0",
    },
    "video-shotcraft": {
      herramienta: "video-shotcraft",
      nodo: "Mac",
      invocacion: "skill video-shotcraft con Remotion y 124 recetas",
      descripcion: "Recetas de plano",
      licencia: "Apache-2.0",
    },
    higgsfield: {
      herramienta: "higgsfield",
      nodo: "pendiente de nodo",
      invocacion: "skill reverse-any-video (requiere aprobación)",
      descripcion: "Desglose de vídeo con aprobación",
      licencia: "con aprobación",
      requiere_aprobacion: true,
    },
    openscreen: {
      herramienta: "openscreen",
      nodo: "Mac",
      invocacion: "app + MCP openscreen (64 herramientas)",
      descripcion: "Grabación de pantalla",
      licencia: "MIT",
    },
  };

  return mapa[intencion] || null;
}

export interface Restriccion {
  requiere_aprobacion?: boolean;
  solo_previz?: boolean;
  creditos?: string;
}

export interface ResultadoEstudioAudiovisual {
  herramienta: string;
  nodo: string;
  invocacion: string;
  descripcion: string;
  licencia?: string;
  restrictcion?: Restriccion;
}

export function comoCapacidadEstudioAudiovisual(
  h: HabilidadEstudioAudiovisual,
  tamano: "tarjeta" | "resumen"
): { id: string; label: string; systemPrompt: string } {
  return {
    id: h.id,
    label: h.nombre,
    systemPrompt: `${h[tamano]} (${h.autor}, ${h.licencia})`,
  };
}

const tipoIngenieria = HABILIDADES_INGENIERIA.find((h) => h.id === "code-review");

export const HABILIDADES_ESTUDIO_AUDITORIO: HabilidadEstudioAudiovisual[] = [
  HABILIDAD_ESTUDIO_AUDITORIO,
  {
    id: "code-review",
    nombre: tipoIngenieria?.nombre || "Revisión de código",
    cuando: "Cuando la persona pide revisar, mejorar o debuggear código.",
    tarjeta:
      "Revisa código con criterio de diseño de StarSeed: jerarquía clara, espacio en blanco, contraste, cohesión con el sistema Crystal Liquid Glass. Usa las herramientas del arsenal para generar diagramas o visualizar datos si es útil.",
    resumen:
      "La revisión de código en StarSeed aplica el Taste Skill y el estudio audiovisual para crear diagramas explicativos. Se centra en la claridad, la coherencia con el ADN del contexto y el uso de patrones armónicos (φ, Fibonacci) para la estructura visual. La paleta, tipografía y cristal líquido son fijados por el ADN del contexto.",
    rutaCompleta: tipoIngenieria?.rutaCompleta || "vendor/habilidades/mattpocock-skills/engineering/code-review/SKILL.md",
    licencia: "MIT",
    autor: "Matt Pocock",
  },
];

export type SkillEstudioAudiovisual = {
  id: string;
  nombre: string;
  cuando: string;
  tarjeta: string;
  resumen: string;
  rutaCompleta: string;
  licencia: "MIT" | "MIT-CC-BY-NC" | "con aprobación";
  autor: string;
  invocacion?: string;
  nodo?: string;
  restriccion?: Restriccion;
};