/**
 * coleccion — gestión de blobs de manifiestos del Enjambre (ENJ1214C).
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 * Contrato: `architecture/enjambre-datos.md`. Una colección es un blob JSON con items que listan otros
 * imanes, estructurados para actualizaciones y distribución distribuida.
 */

export const MIME_COLECCION = "application/vnd.starseed.coleccion+json";

export interface ItemColeccion {
  nombre: string;
  iman: string;
  bytes: number;
  mime?: string;
}

export interface Coleccion {
  v: 1;
  titulo: string;
  canal?: string;
  creada: number;
  items: ItemColeccion[];
}

const RE_CANAL = /^app\/[a-z0-9\-]{1,32}\/[a-z0-9\-]{1,32}$/;

export function canalValido(c: string): boolean {
  return RE_CANAL.test(c);
}

export function totalBytes(c: Coleccion): number {
  return c.items.reduce((sum, item) => sum + item.bytes, 0);
}

export function diferencia(vieja: Coleccion, nueva: Coleccion) {
  const viejosMap = new Map(vieja.items.map(i => [i.nombre, i]));
  const nuevos: ItemColeccion[] = [];
  const cambiados: ItemColeccion[] = [];
  const quitados: string[] = [];

  for (const item of nueva.items) {
    const viejo = viejosMap.get(item.nombre);
    if (!viejo) {
      nuevos.push(item);
    } else if (viejo.iman !== item.iman) {
      cambiados.push(item);
    }
    viejosMap.delete(item.nombre);
  }

  for (const nombre of viejosMap.keys()) {
    quitados.push(nombre);
  }

  return { nuevos, cambiados, quitados };
}

const MAX_TAMANO_BYTES = 64 * 1024 * 1024; // 64 GiB
const MIN_NOMBRE = 1;
const MAX_NOMBRE = 200;
const MIN_ITEMS = 1;
const MAX_ITEMS = 500;
const MIN_TITULO = 1;
const MAX_TITULO = 120;

function nombreValido(nombre: string): boolean {
  if (nombre.length < MIN_NOMBRE || nombre.length > MAX_NOMBRE) return false;
  if (nombre.includes("..") || nombre.includes("/")) return false;
  if (/[\u0000-\u001f\u007f-\u009f]/.test(nombre)) return false;
  return true;
}

function bytesValido(bytes: number): boolean {
  return Number.isInteger(bytes) && bytes >= 0 && bytes <= MAX_TAMANO_BYTES;
}

function imanValido(iman: string): boolean {
  if (typeof iman !== "string" || !iman.startsWith("starseed:")) return false;
  // Validación mínima: debe tener al menos el prefijo y el xt
  const cuerpo = iman.slice("starseed:".length);
  if (!cuerpo) return false;
  // El imán debe contener xt=urn:ss256:raíz
  return cuerpo.includes("xt=");
}

export function validarColeccion(x: unknown): { ok: true; coleccion: Coleccion } | { ok: false; error: string } {
  if (typeof x !== "object" || x === null || Array.isArray(x)) {
    return { ok: false, error: "colección debe ser un objeto" };
  }

  const c = x as Record<string, unknown>;

  // Validar título
  const titulo = c.titulo;
  if (typeof titulo !== "string" || titulo.length < MIN_TITULO || titulo.length > MAX_TITULO) {
    return { ok: false, error: `título inválido: debe tener entre ${MIN_TITULO} y ${MAX_TITULO} caracteres` };
  }

  // Validar items
  const items = c.items;
  if (!Array.isArray(items)) {
    return { ok: false, error: "items debe ser un array" };
  }
  if (items.length < MIN_ITEMS || items.length > MAX_ITEMS) {
    return { ok: false, error: `items debe tener entre ${MIN_ITEMS} y ${MAX_ITEMS} elementos` };
  }

  // Validar cada item y verificar nombres repetidos
  const nombresVistos = new Set<string>();
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    if (typeof item !== "object" || item === null || Array.isArray(item)) {
      return { ok: false, error: `items[${i}] debe ser un objeto` };
    }

    const nombreItem = item.nombre;
    const imanItem = item.iman;
    const bytesItem = item.bytes;

    if (typeof nombreItem !== "string" || !nombreValido(nombreItem)) {
      return { ok: false, error: `item[${i}].nombre inválido: debe tener entre ${MIN_NOMBRE} y ${MAX_NOMBRE} caracteres, sin '..' ni '/'` };
    }

    if (nombresVistos.has(nombreItem)) {
      return { ok: false, error: `nombre repetido: "${nombreItem}"` };
    }
    nombresVistos.add(nombreItem);

    if (typeof imanItem !== "string" || !imanValido(imanItem)) {
      return { ok: false, error: `item[${i}].iman inválido: debe comenzar con "starseed:"` };
    }

    if (!bytesValido(bytesItem)) {
      return { ok: false, error: `item[${i}].bytes inválido: debe ser entero entre 0 y ${MAX_TAMANO_BYTES / 1024 / 1024} GiB` };
    }
  }

  // Validar canal si está presente
  const canal = c.canal as string | undefined;
  if (canal !== undefined && !canalValido(canal)) {
    return { ok: false, error: `canal inválido: debe tener formato "app/<sistema>/<canal>"` };
  }

  // Construir la colección validada
  const coleccion: Coleccion = {
    v: 1,
    titulo: titulo,
    canal: canal !== undefined ? (canal as string) : undefined,
    creada: typeof c.creada === "number" ? c.creada : 0,
    items: items as ItemColeccion[],
  };

  return { ok: true, coleccion };
}

export function serializarColeccion(c: Coleccion): Uint8Array {
  const data: Record<string, unknown> = {
    v: c.v,
    titulo: c.titulo,
    items: c.items,
  };
  if (c.canal !== undefined) {
    data.canal = c.canal;
  }
  if (c.creada !== undefined) {
    data.creada = c.creada;
  }
  const json = JSON.stringify(data);
  return new TextEncoder().encode(json);
}

export function leerColeccion(bytes: Uint8Array): { ok: true; coleccion: Coleccion } | { ok: false; error: string } {
  if (bytes.length > 1_048_576) {
    return { ok: false, error: "colección excede 1 MiB" };
  }

  try {
    const texto = new TextDecoder("utf-8").decode(bytes);
    const data = JSON.parse(texto);

    const resultado = validarColeccion(data);
    if (!resultado.ok) {
      return resultado;
    }

    return { ok: true, coleccion: resultado.coleccion };
  } catch {
    return { ok: false, error: "colección no es JSON válido" };
  }
}
