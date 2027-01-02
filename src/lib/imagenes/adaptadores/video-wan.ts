/**
 * Vídeo con Wan2.2 (REP-wan-video-wan2-2). Texto o imagen a vídeo en un ComfyUI PROPIO: el de este aparato o el de
 * otro de tus servidores. El grafo sigue la plantilla pública de Comfy-Org «video_wan2_2_5B_ti2v» (solo nodos del
 * núcleo); no se copia código de Wan2.2. Nada se sondea, sube ni descarga hasta que la persona pide un vídeo.
 */
import { WAN22_5B, elegirAparatoVideo, type AparatoVideo, type ArchivoModelo, type TamanoVideo } from "@/lib/imagenes/modelos-video";
import { enviarFlujo, salud, type FetchHttp, type OpcionesFlujo } from "./comfyui-cliente";

export interface PeticionVideo { prompt: string; segundos?: number; vertical?: boolean; semilla?: number; imagen?: Blob }
export interface DireccionVideo { url: string; nombre: string }
export type ResultadoVideo =
  | { ok: true; url: string; aparato: string; tamano: TamanoVideo }
  | { ok: false; motivo: string; descargar?: readonly ArchivoModelo[] };

const SONDEO_MS = 6_000;
const TOPE_MS = 60 * 60_000;
/** Cargador de ComfyUI y entrada donde cada uno enseña los archivos que tiene. */
const CARGADOR = { diffusion_models: ["UNETLoader", "unet_name"], text_encoders: ["CLIPLoader", "clip_name"], vae: ["VAELoader", "vae_name"] } as const;
const NEGATIVO = "overexposed, static, blurry details, subtitles, worst quality, low quality, jpeg artifacts, deformed, extra fingers, still picture";

/** Grafo en formato API. `imagen`: nombre ya subido a ComfyUI, si se anima una imagen. */
export function grafoWan(p: { prompt: string; segundos?: number; semilla: number; tamano: TamanoVideo; imagen?: string }): Record<string, { class_type: string; inputs: Record<string, unknown> }> {
  const [modelo, clip, vae] = WAN22_5B.archivos;
  const pedidos = Number.isFinite(p.segundos) ? (p.segundos as number) : WAN22_5B.segundosMax;
  const segundos = Math.max(1, Math.min(WAN22_5B.segundosMax, Math.round(pedidos)));
  return {
    "1": { class_type: "UNETLoader", inputs: { unet_name: modelo.nombre, weight_dtype: "default" } },
    "2": { class_type: "CLIPLoader", inputs: { clip_name: clip.nombre, type: "wan", device: "default" } },
    "3": { class_type: "VAELoader", inputs: { vae_name: vae.nombre } },
    "4": { class_type: "ModelSamplingSD3", inputs: { model: ["1", 0], shift: 8 } },
    "5": { class_type: "CLIPTextEncode", inputs: { text: p.prompt, clip: ["2", 0] } },
    "6": { class_type: "CLIPTextEncode", inputs: { text: NEGATIVO, clip: ["2", 0] } },
    // El número de fotogramas tiene que ser 4n + 1.
    "7": { class_type: "Wan22ImageToVideoLatent", inputs: { vae: ["3", 0], width: p.tamano.ancho, height: p.tamano.alto, length: segundos * WAN22_5B.fps + 1, batch_size: 1, ...(p.imagen ? { start_image: ["12", 0] } : {}) } },
    "8": { class_type: "KSampler", inputs: { seed: p.semilla, steps: 20, cfg: 5, sampler_name: "uni_pc", scheduler: "simple", denoise: 1, model: ["4", 0], positive: ["5", 0], negative: ["6", 0], latent_image: ["7", 0] } },
    "9": { class_type: "VAEDecode", inputs: { samples: ["8", 0], vae: ["3", 0] } },
    "10": { class_type: "CreateVideo", inputs: { images: ["9", 0], fps: WAN22_5B.fps } },
    // ComfyUI reciente lee «format.codec»; los anteriores, «codec». Cada uno ignora la clave que no conoce.
    "11": { class_type: "SaveVideo", inputs: { video: ["10", 0], filename_prefix: "video/starseed", format: "auto", codec: "auto", "format.codec": "auto" } },
    ...(p.imagen ? { "12": { class_type: "LoadImage", inputs: { image: p.imagen } } } : {}),
  };
}

const conTope = (f: typeof fetch, ms: number): FetchHttp => (url, init) =>
  f(url, { ...init, credentials: "omit", signal: AbortSignal.timeout(ms) });

/** Con una ejecución fallida (p. ej. sin memoria) el historial lo dice: se convierte en error ya, sin esperar al tope. */
const conFallosDeEjecucion = (f: FetchHttp): FetchHttp => async (url, init) => {
  if (!url.includes("/history/")) return f(url, init);
  // Un corte suelto de red no tira una generación de minutos: se pregunta otra vez.
  const r = await f(url, init).catch(() => f(url, init));
  if (!r.ok) return r;
  const texto = await r.text();
  if (!/"status_str"\s*:\s*"error"/.test(texto)) return { ok: true, status: r.status, text: async () => texto };
  const detalle = /"exception_message"\s*:\s*"((?:[^"\\]|\\.)*)"/.exec(texto)?.[1];
  return { ok: false, status: 500, text: async () => detalle?.replace(/\\n/g, " ").trim() || "la generación falló dentro de ComfyUI" };
};

/** Pregunta a un ComfyUI su memoria y qué archivos del modelo le faltan; `null` si no contesta. */
export async function mirarAparato(d: DireccionVideo, f: typeof fetch): Promise<AparatoVideo | null> {
  const pedir = conTope(f, SONDEO_MS);
  const s = await salud(d.url, pedir);
  const gpu = s.ok ? s.salud.dispositivos[0] : undefined;
  if (!gpu) return null;
  const faltan = (await Promise.all(WAN22_5B.archivos.map(async (a) => {
    const [nodo, entrada] = CARGADOR[a.carpeta];
    try {
      const r = await pedir(`${d.url.replace(/\/+$/, "")}/object_info/${nodo}`, { method: "GET", headers: {}, redirect: "manual" });
      // El nombre puede venir dentro de una subcarpeta; se exige el nombre entero.
      const lista = JSON.stringify((JSON.parse(await r.text()) as Record<string, { input?: { required?: Record<string, unknown> } }>)[nodo]?.input?.required?.[entrada] ?? []);
      return lista.includes(`"${a.nombre}"`) ? null : a;
    } catch { return a; }
  }))).filter((a): a is ArchivoModelo => a !== null);
  return { url: d.url, nombre: d.nombre, tipo: gpu.tipo, vramGB: gpu.vramTotalBytes === null ? null : gpu.vramTotalBytes / 1024 ** 3, faltan };
}

async function subirImagen(base: string, imagen: Blob, f: typeof fetch): Promise<string | null> {
  const cuerpo = new FormData();
  cuerpo.append("image", imagen, `starseed-${Date.now()}.${imagen.type.split("/")[1]?.replace(/[^a-z0-9]/gi, "") || "png"}`);
  try {
    const r = await f(`${base.replace(/\/+$/, "")}/upload/image`, { method: "POST", body: cuerpo, credentials: "omit", signal: AbortSignal.timeout(60_000) });
    const o = (r.ok ? await r.json() : null) as { name?: unknown; subfolder?: unknown } | null;
    if (typeof o?.name !== "string" || !o.name) return null;
    return typeof o.subfolder === "string" && o.subfolder ? `${o.subfolder}/${o.name}` : o.name;
  } catch { return null; }
}

/** Genera el vídeo en el mejor aparato de `direcciones` (de más cerca a más lejos). Nunca lanza. */
export async function generarVideoWan(p: PeticionVideo, direcciones: readonly DireccionVideo[], f: typeof fetch = (...a) => fetch(...a), o: OpcionesFlujo = {}): Promise<ResultadoVideo> {
  const unicas = [...new Map(direcciones.map((d) => [d.url.replace(/\/+$/, ""), d])).values()];
  const vistos = (await Promise.all(unicas.map((d) => mirarAparato(d, f)))).filter((a): a is AparatoVideo => a !== null);
  const e = elegirAparatoVideo(vistos, p.vertical);
  if (!e.ok) return e;
  const imagen = p.imagen ? await subirImagen(e.aparato.url, p.imagen, f) : undefined;
  if (imagen === null) return { ok: false, motivo: `No se pudo enviar tu imagen a ${e.aparato.nombre}.` };
  const semilla = Number.isInteger(p.semilla) && (p.semilla as number) >= 0 ? (p.semilla as number) : Math.floor(Math.random() * 2 ** 32);
  const r = await enviarFlujo(e.aparato.url, grafoWan({ ...p, semilla, tamano: e.tamano, imagen }), "starseed-video", conFallosDeEjecucion(conTope(f, 30_000)), { intervaloMs: 3_000, tiempoTopeMs: TOPE_MS, ...o });
  return r.ok ? { ok: true, url: r.imagenes[0].url, aparato: e.aparato.nombre, tamano: e.tamano } : { ok: false, motivo: r.motivo };
}
