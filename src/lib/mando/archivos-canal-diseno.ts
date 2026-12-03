// Adjuntos multiformato del canal de diseño MetaGenesis · módulo puro.
// Sin `node:*` ni React: lo importa el cliente y solo transforma datos.
// La Biblioteca es el enlace principal; Drive queda como respaldo secundario.
// Nunca devuelve rutas absolutas del disco: `ruta_capa` siempre es relativa y segura.

export type FormatoAdjuntoDiseno =
  | "vector-svg" | "imagen" | "video" | "audio" | "timeline" | "blender-3d"
  | "lut" | "hyperframes-html" | "json" | "markdown" | "csv" | "archivo";

export interface AdjuntoCanalDiseno {
  nombre: string; formato: FormatoAdjuntoDiseno; tamano: number; ruta_capa: string;
  url_biblioteca: string; url_visor: string; url_drive: string;
}

export const FORMATOS_DISENO: readonly FormatoAdjuntoDiseno[] = [
  "vector-svg", "imagen", "video", "audio", "timeline", "blender-3d",
  "lut", "hyperframes-html", "json", "markdown", "csv", "archivo",
];

const ETIQUETAS: Record<FormatoAdjuntoDiseno, string> = {
  "vector-svg": "Vector SVG", imagen: "Imagen", video: "Vídeo", audio: "Audio",
  timeline: "Línea de tiempo", "blender-3d": "Blender 3D", lut: "LUT de color",
  "hyperframes-html": "HTML HyperFrames", json: "JSON", markdown: "Markdown",
  csv: "CSV", archivo: "Archivo",
};

const EXTENSIONES: Record<string, FormatoAdjuntoDiseno> = {
  svg: "vector-svg", svgz: "vector-svg",
  png: "imagen", jpg: "imagen", jpeg: "imagen", webp: "imagen", gif: "imagen", avif: "imagen", heic: "imagen", jxl: "imagen",
  mp4: "video", webm: "video", mov: "video", mkv: "video", m4v: "video", avi: "video", mpg: "video", mxf: "video",
  mp3: "audio", wav: "audio", ogg: "audio", flac: "audio", m4a: "audio", aac: "audio", opus: "audio",
  otio: "timeline", edl: "timeline", aaf: "timeline", fcpxml: "timeline", kdenlive: "timeline", drp: "timeline",
  blend: "blender-3d", blend1: "blender-3d", obj: "blender-3d", fbx: "blender-3d", glb: "blender-3d", gltf: "blender-3d",
  usd: "blender-3d", usdz: "blender-3d", abc: "blender-3d", stl: "blender-3d", ply: "blender-3d", dae: "blender-3d",
  cube: "lut", "3dl": "lut", look: "lut", csp: "lut", vlt: "lut",
  html: "hyperframes-html", htm: "hyperframes-html", json: "json", jsonl: "json",
  md: "markdown", markdown: "markdown", csv: "csv", tsv: "csv",
};

/** Etiqueta visible en español para cada formato del canal. PURA. */
export function etiquetaFormatoDiseno(formato: FormatoAdjuntoDiseno): string {
  return ETIQUETAS[formato] ?? ETIQUETAS.archivo;
}

/** Normaliza la lista cruda del canal al modelo tipado. PURA. */
export function normalizarAdjuntosDiseno(raw: unknown): AdjuntoCanalDiseno[] {
  if (!Array.isArray(raw)) return [];
  return raw.map(normalizarUno).filter((a): a is AdjuntoCanalDiseno => a !== null);
}

/** Agrupa por formato en el orden fijo de `FORMATOS_DISENO`. PURA. */
export function agruparAdjuntosPorFormato(
  lista: readonly AdjuntoCanalDiseno[],
): Record<FormatoAdjuntoDiseno, AdjuntoCanalDiseno[]> {
  const grupos = Object.fromEntries(
    FORMATOS_DISENO.map((f) => [f, [] as AdjuntoCanalDiseno[]]),
  ) as Record<FormatoAdjuntoDiseno, AdjuntoCanalDiseno[]>;
  for (const a of lista) grupos[a.formato]?.push(a);
  return grupos;
}

const texto = (x: unknown): string => (typeof x === "string" ? x.trim() : "");
const esFormato = (x: unknown): x is FormatoAdjuntoDiseno =>
  typeof x === "string" && (FORMATOS_DISENO as readonly string[]).includes(x);
const extension = (nombre: string): string => {
  const limpio = nombre.split(/[?#]/)[0] ?? "";
  const punto = limpio.lastIndexOf(".");
  return punto >= 0 ? limpio.slice(punto + 1).toLowerCase() : "";
};
const normalizarRuta = (x: unknown): string => {
  const bruto = texto(x).replace(/\\/g, "/");
  if (!bruto || bruto.startsWith("/") || bruto.startsWith("~") || /^[a-zA-Z]:\//.test(bruto)) return "";
  if (/[\u0000-\u001f]/.test(bruto)) return "";
  const partes = bruto.split("/").filter((p) => p !== "" && p !== ".");
  if (partes.some((p) => p === ".." || p.includes(":"))) return "";
  return partes.join("/");
};
const normalizarUrl = (x: unknown): string => {
  const bruto = texto(x);
  if (!bruto || /[\u0000-\u001f]/.test(bruto)) return "";
  if (bruto.startsWith("/")) return bruto.startsWith("//") ? "" : bruto;
  try {
    const url = new URL(bruto);
    const seguro = (url.protocol === "https:" || url.protocol === "http:") && !url.username && !url.password;
    return seguro ? bruto : "";
  } catch { return ""; }
};
const normalizarTamano = (x: unknown): number => {
  const n = typeof x === "number" ? x : typeof x === "string" && x.trim() !== "" ? Number(x) : NaN;
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
};
const baseDe = (ruta: string): string => ruta.split("/").filter(Boolean).pop() ?? "";
const formatoDe = (nombre: string, ruta: string, declarado: unknown): FormatoAdjuntoDiseno =>
  esFormato(declarado) ? declarado : EXTENSIONES[extension(nombre) || extension(ruta)] ?? "archivo";
const enlaceBiblioteca = (ruta: string): string =>
  ruta ? `/library?tab=personal&capa=produccion-starseed&ruta=${encodeURIComponent(ruta)}` : "";

function normalizarUno(bruto: unknown): AdjuntoCanalDiseno | null {
  if (!bruto || typeof bruto !== "object" || Array.isArray(bruto)) return null;
  const o = bruto as Record<string, unknown>;
  const ruta = normalizarRuta(o.ruta_capa ?? o.ruta);
  const drive = normalizarUrl(o.url_drive);
  const nombre = texto(o.nombre) || baseDe(ruta) || baseDe(drive);
  if (!nombre) return null;
  return {
    nombre, formato: formatoDe(nombre, ruta, o.formato), tamano: normalizarTamano(o.tamano),
    ruta_capa: ruta, url_biblioteca: enlaceBiblioteca(ruta), url_visor: normalizarUrl(o.url_visor), url_drive: drive,
  };
}
