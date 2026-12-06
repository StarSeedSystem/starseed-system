/**
 * Estudio audiovisual · Habilidad pura que mapea intención → herramienta del arsenal ARS1205.
 * Módulo PURO: solo datos y funciones sin red, disco ni reloj (sirve en cliente y servidor).
 * Contrato: architecture/arsenal-audiovisual-1205.md §2 y scripts/puente/arsenal_audiovisual.py
 */

export interface HerramientaAudiovisual {
  /** Nombre canónico de la herramienta (p. ej. "Manim", "Lemo-Opuscar"). */
  herramienta: string;
  /** Nodo(s) donde corre: "mac", "maggabox", "pendiente". */
  nodo: string;
  /** Cómo se invoca (texto del campo `como` de arsenal_audiovisual.py). */
  como: string;
  /** Restricción de licencia o créditos (reverse-any-video y Higgsfield solo con aprobación; MMAudio solo previz no comercial). */
  licencia: string;
}

type IntencionClave =
  | "diagrama o dato animado"
  | "montaje al ritmo"
  | "efecto pixel"
  | "película con estilo de cine"
  | "promo de producto"
  | "escena 3D"
  | "físicas en la web"
  | "demo de pantalla"
  | "recortar a una persona del fondo"
  | "música de fondo"
  | "efectos de sonido"
  | "desglosar un vídeo de referencia"
  | "storyboard"
  | "primer corte de A-roll"
  | "b-roll libre";

export const INTENCIONES_ESTUDIO_AUDIOVISUAL: Record<IntencionClave, HerramientaAudiovisual> = {
  "diagrama o dato animado": {
    herramienta: "Manim",
    nodo: "mac",
    como: "~/.starseed/venvs/estudio/bin/python -m manim -qh escena.py Clase (diagramas, datos y explicaciones animadas)",
    licencia: "MIT",
  },
  "montaje al ritmo": {
    herramienta: "librosa",
    nodo: "mac, maggabox",
    como: "~/.starseed/venvs/estudio/bin/python scripts/arsenal/ritmo_librosa.py pista.mp3 --salida mapa.json --fps 24 (tempo, pulsos, secciones, rejilla de cortes)",
    licencia: "ISC",
  },
  "efecto pixel": {
    herramienta: "pixelfx",
    nodo: "mac, maggabox",
    como: "skill «pixelfx»; cd ~/.starseed/arsenal/skills/pixelfx && node tools/render.mjs <categoria>/<efecto> [--sheet] (244 efectos pixel art)",
    licencia: "MIT (fuente Patch Pixel excluida)",
  },
  "película con estilo de cine": {
    herramienta: "Lemo-Opuscar",
    nodo: "mac",
    como: "skill «lemo-opuscar» (Claude Code, Antigravity, Codex, Hermes); 99 estilos de cine hechos en código; LIB=~/lemo-opuscar",
    licencia: "código MIT · guías CC BY-NC 4.0 con permiso para películas propias (también comerciales); no redistribuir las guías",
  },
  "promo de producto": {
    herramienta: "Video ShotCraft",
    nodo: "mac",
    como: "skill «video-shotcraft»: 124 recetas de plano, plantilla Ink Press, sincronía al ritmo (Remotion)",
    licencia: "Apache-2.0 · Remotion pide licencia a empresas (gratis a personas y equipos pequeños) · créditos de Freesound",
  },
  "escena 3D": {
    herramienta: "MCP for Blender",
    nodo: "mac",
    como: "MCP «blender» en Claude Code, Antigravity, Codex y Hermes (uvx mcp-for-blender); Blender abierto → N → MCP → Start MCP Server (puerto 9876)",
    licencia: "GPL-3.0 (telemetría apagada)",
  },
  "físicas en la web": {
    herramienta: "React Three Rapier",
    nodo: "mac",
    como: "~/.starseed/arsenal/estudio-r3f (react 19, @react-three/fiber 9, drei, @react-three/rapier 2): físicas para escenas 3D web, HyperFrames y lienzos del OS",
    licencia: "MIT",
  },
  "demo de pantalla": {
    herramienta: "OpenScreen",
    nodo: "mac",
    como: "app + MCP «openscreen» (64 herramientas: grabar, zoom automático, cursor, subtítulos, exportar) y skills openscreen-*; requiere permiso de Grabación de pantalla",
    licencia: "MIT",
  },
  "recortar a una persona del fondo": {
    herramienta: "Robust Video Matting",
    nodo: "mac, maggabox",
    como: "~/.starseed/venvs/estudio/bin/python scripts/arsenal/rvm_matting.py entrada.mp4 salida.mov --fondo transparente|verde|#RRGGBB|fondo.png (personas, sin pantalla verde; ONNX CoreML/CPU)",
    licencia: "GPL-3.0",
  },
  "música de fondo": {
    herramienta: "ACE-Step 1.5",
    nodo: "mac",
    como: "scripts/arsenal/musica_ace.sh «estilo» salida.mp3 60 90 «D major» (instrumental, Metal; modelos GGUF desde la Maggabox bajo demanda)",
    licencia: "MIT",
  },
  "efectos de sonido": {
    herramienta: "MMAudio",
    nodo: "pendiente",
    como: "efectos sincronizados a vídeo: pendiente de nodo con ≥ 8 GB libres (small_16k ~3,5 GB); hasta entonces SFX con Freesound CC0 (sfx-source.py de ShotCraft) o ElevenLabs/Higgsfield con aprobación",
    licencia: "código MIT · PESOS CC BY-NC 4.0: solo bocetos y previz no comerciales",
  },
  "desglosar un vídeo de referencia": {
    herramienta: "Reverse Any Video",
    nodo: "mac",
    como: "skill «reverse-any-video»: desglosa un vídeo de referencia en proyecto HyperFrames editable (planos, ritmo, estilo)",
    licencia: "función Pro de HyperFrames: cuenta HeyGen y créditos; solo con aprobación de Maggasukha",
  },
  "storyboard": {
    herramienta: "Storyboard",
    nodo: "mac",
    como: "skill «storyboard»: guion gráfico de cuadros fijos con Aceptar/Revisar/Nueva idea (revise.py gasta créditos de Claude); transcripción local con whisper.cpp",
    licencia: "sin licencia declarada (uso interno); Deepgram es de pago, se usa whisper.cpp local",
  },
  "primer corte de A-roll": {
    herramienta: "Rough Cut",
    nodo: "mac",
    como: "skill «rough-cut»: primer corte de A-roll (tomas malas, silencios) desde transcripción por palabra; usa whisper.cpp local, gratis",
    licencia: "sin licencia declarada (uso interno)",
  },
  "b-roll libre": {
    herramienta: "Free B-Roll",
    nodo: "mac, maggabox",
    como: "skill «b-roll»: Pixabay y Unsplash con clave puesta; Pexels pendiente; registra licencias en broll/SOURCES.md",
    licencia: "sin licencia declarada (uso interno); claves gratis de Pixabay/Unsplash",
  },
};

function normalizar(clave: string): IntencionClave | null {
  const limpia = clave.trim().toLowerCase();
  const encontrada = Object.keys(INTENCIONES_ESTUDIO_AUDIOVISUAL).find(
    (k) => k.toLowerCase() === limpia,
  );
  return (encontrada as IntencionClave) ?? null;
}

export function herramientaPorIntencion(intencion: string): HerramientaAudiovisual | null {
  const clave = normalizar(intencion);
  if (!clave) return null;
  return INTENCIONES_ESTUDIO_AUDIOVISUAL[clave];
}
