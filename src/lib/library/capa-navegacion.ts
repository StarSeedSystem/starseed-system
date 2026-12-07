// Navegación pura de la capa personal «Producción StarSeed» (BIB1206).
// Traduce los parámetros del canal (capa, ruta, archivo) a una ubicación segura
// dentro de la capa, decide cómo se ve cada archivo y arma el enlace al árbol
// gemelo de Google Drive. Sin disco, red ni procesos: eso lo hace la API.

export const CAPA_PRODUCCION = "produccion-starseed";

export type TipoEntradaCapa = "carpeta" | "archivo";

export type EntradaCapa = {
  nombre: string;
  ruta: string;
  tipo: TipoEntradaCapa;
  tamano?: number;
  modificado?: string;
};

export type ListadoCapa = {
  capa: string;
  ruta: string;
  entradas: EntradaCapa[];
  driveUrl: string | null;
};

export type FormatoVista =
  | "imagen"
  | "video"
  | "markdown"
  | "audio"
  | "pdf"
  | "texto"
  | "otro";

export type PlanLecturaCapa = {
  ruta: string;
  mime: string;
  inline: boolean;
};

export type MigasCapa = { nombre: string; ruta: string };

export type UbicacionCapa = {
  capa: typeof CAPA_PRODUCCION;
  ruta: string;
  archivo: string | null;
};

export type EntradaCrudaCapa = {
  nombre?: unknown;
  esCarpeta?: unknown;
  tipo?: unknown;
  tamanoBytes?: unknown;
  tamano?: unknown;
  modificado?: unknown;
};

const EXT_PELIGROSAS = new Set([
  "js", "mjs", "cjs", "sh", "bat", "cmd", "php", "py", "rb", "pl", "exe", "dll", "so",
]);

const MIME_POR_EXT: Record<string, string> = {
  png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif",
  webp: "image/webp", svg: "image/svg+xml", avif: "image/avif", bmp: "image/bmp", ico: "image/x-icon",
  mp4: "video/mp4", webm: "video/webm", mov: "video/quicktime", mkv: "video/x-matroska", avi: "video/x-msvideo",
  mp3: "audio/mpeg", wav: "audio/wav", ogg: "audio/ogg", flac: "audio/flac", m4a: "audio/mp4", aac: "audio/aac",
  pdf: "application/pdf",
  md: "text/markdown; charset=utf-8", markdown: "text/markdown; charset=utf-8", mdx: "text/markdown; charset=utf-8",
  txt: "text/plain; charset=utf-8", csv: "text/csv; charset=utf-8", json: "application/json; charset=utf-8",
  html: "text/html; charset=utf-8", htm: "text/html; charset=utf-8", css: "text/css; charset=utf-8",
};

const FORMATO_POR_EXT: Record<string, FormatoVista> = {
  png: "imagen", jpg: "imagen", jpeg: "imagen", gif: "imagen", webp: "imagen",
  svg: "imagen", avif: "imagen", bmp: "imagen", ico: "imagen",
  mp4: "video", webm: "video", mov: "video", mkv: "video", avi: "video", m4v: "video",
  mp3: "audio", wav: "audio", ogg: "audio", flac: "audio", m4a: "audio", aac: "audio",
  pdf: "pdf",
  md: "markdown", markdown: "markdown", mdx: "markdown",
  txt: "texto", csv: "texto", json: "texto", html: "texto", htm: "texto", css: "texto",
};

function extensionDe(nombre: string): string {
  const limpio = String(nombre ?? "").split(/[?#]/)[0].toLowerCase();
  return limpio.includes(".") ? limpio.slice(limpio.lastIndexOf(".") + 1) : "";
}

/** `true` solo para el identificador exacto de la capa de Producción StarSeed. */
export function esCapaProduccion(capa: string | null | undefined): boolean {
  return (capa ?? "").trim().toLowerCase() === CAPA_PRODUCCION;
}

/**
 * Normaliza una ruta relativa a la capa. Devuelve `null` si intenta salir del
 * árbol (.., absolutas, unidades de Windows, bytes nulos). La raíz es "".
 */
export function normalizarRutaCapa(ruta: string | null | undefined): string | null {
  if (ruta == null) return "";
  let cruda = String(ruta).trim();
  if (cruda === "") return "";

  let decodificada = cruda;
  try {
    decodificada = decodeURIComponent(cruda);
    decodificada = decodeURIComponent(decodificada);
  } catch {
    return null;
  }
  if (decodificada.includes("\0")) return null;

  const conBarras = decodificada.replace(/\\/g, "/");
  if (conBarras.startsWith("/")) return null;
  if (/^[a-zA-Z]:/.test(conBarras)) return null;
  if (/(^|\/)\.\.(\/|$)/.test(conBarras) || cruda.includes("..")) return null;

  const partes = conBarras.split("/").filter((parte) => parte !== "" && parte !== ".");
  if (partes[0] === CAPA_PRODUCCION) partes.shift();
  return partes.join("/");
}

/**
 * Ubicación que pide un enlace del canal. Si trae archivo, la carpeta mostrada
 * es la que lo contiene (aunque `ruta` venga vacía o desactualizada).
 */
export function resolverUbicacionCapa(
  capa: string | null | undefined,
  ruta: string | null | undefined,
  archivo: string | null | undefined,
): UbicacionCapa | null {
  if (!esCapaProduccion(capa)) return null;

  const rutaSegura = normalizarRutaCapa(ruta);
  if (rutaSegura === null) return null;

  let archivoSeguro: string | null = null;
  if (archivo) {
    archivoSeguro = normalizarRutaCapa(archivo);
    if (archivoSeguro === null || archivoSeguro === "") return null;
    // Un nombre suelto se entiende dentro de la carpeta que pide el enlace.
    if (!archivoSeguro.includes("/") && rutaSegura) {
      archivoSeguro = `${rutaSegura}/${archivoSeguro}`;
    }
  }

  const carpeta = archivoSeguro && archivoSeguro.includes("/")
    ? archivoSeguro.slice(0, archivoSeguro.lastIndexOf("/"))
    : rutaSegura;

  return { capa: CAPA_PRODUCCION, ruta: carpeta, archivo: archivoSeguro };
}

/** Formato de vista previa según la extensión del nombre o de la URL. */
export function formatoVistaPorNombre(nombre: string): FormatoVista {
  return FORMATO_POR_EXT[extensionDe(nombre)] ?? "otro";
}

/** MIME conservador: lo desconocido se sirve como binario, nunca como código. */
export function mimeCapaPorNombre(nombre: string): string {
  return MIME_POR_EXT[extensionDe(nombre)] ?? "application/octet-stream";
}

/**
 * Plan de lectura de un archivo de la capa. `null` si la ruta es insegura o la
 * extensión es ejecutable. El HTML solo se sirve como descarga, jamás en línea.
 */
export function planLecturaCapa(nombre: string): PlanLecturaCapa | null {
  const ruta = normalizarRutaCapa(nombre);
  if (ruta === null || ruta === "") return null;
  const ext = extensionDe(ruta);
  if (EXT_PELIGROSAS.has(ext)) return null;
  return { ruta, mime: mimeCapaPorNombre(ruta), inline: ext !== "html" && ext !== "htm" };
}

function nombreValido(nombre: string): boolean {
  if (!nombre || nombre === "." || nombre === "..") return false;
  if (nombre.startsWith(".")) return false;
  return !/[\\/\0]/.test(nombre);
}

function unirRutaCapa(base: string, nombre: string): string | null {
  const padre = normalizarRutaCapa(base);
  if (padre === null || !nombreValido(nombre)) return null;
  return padre ? `${padre}/${nombre}` : nombre;
}

/** Convierte entradas crudas (fs o neurona) en un listado ordenado y saneado. */
export function construirEntradasCapa(
  rutaBase: string,
  crudos: EntradaCrudaCapa[],
): EntradaCapa[] {
  if (normalizarRutaCapa(rutaBase) === null) return [];
  const salida: EntradaCapa[] = [];

  for (const crudo of crudos) {
    if (typeof crudo.nombre !== "string") continue;
    const nombre = crudo.nombre.trim();
    const ruta = unirRutaCapa(rutaBase, nombre);
    if (ruta === null) continue;

    const tipo: TipoEntradaCapa =
      crudo.esCarpeta === true || crudo.tipo === "carpeta" ? "carpeta" : "archivo";
    const bruto = typeof crudo.tamanoBytes === "number" ? crudo.tamanoBytes : crudo.tamano;
    const tamano = typeof bruto === "number" && Number.isFinite(bruto) ? bruto : undefined;
    const modificado = typeof crudo.modificado === "string" ? crudo.modificado : undefined;

    salida.push({
      nombre,
      ruta,
      tipo,
      ...(tamano !== undefined ? { tamano } : {}),
      ...(modificado ? { modificado } : {}),
    });
  }

  return salida.sort((a, b) =>
    a.tipo === b.tipo
      ? a.nombre.localeCompare(b.nombre, "es")
      : a.tipo === "carpeta" ? -1 : 1,
  );
}

/** Migas acumuladas («4 · Identidad» → «4 · Identidad/Avatares» → …). */
export function migasDeRuta(ruta: string | null | undefined): MigasCapa[] {
  const limpia = normalizarRutaCapa(ruta);
  if (!limpia) return [];
  const partes = limpia.split("/");
  return partes.map((nombre, indice) => ({
    nombre,
    ruta: partes.slice(0, indice + 1).join("/"),
  }));
}

/**
 * Enlace a la carpeta gemela en Google Drive. El árbol vive dentro de
 * «Pláticas y videos › Producción StarSeed»; la búsqueda de Drive lo encuentra
 * sin inventar identificadores que la API no conoce.
 */
export function enlaceDriveCapa(ruta: string | null | undefined): string | null {
  const limpia = normalizarRutaCapa(ruta);
  if (limpia === null) return null;
  const consulta = limpia ? `Producción StarSeed/${limpia}` : "Producción StarSeed";
  return `https://drive.google.com/drive/search?q=${encodeURIComponent(consulta)}`;
}
