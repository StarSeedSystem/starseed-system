import type { SkillCapability } from "@/ai/astraura/skills";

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