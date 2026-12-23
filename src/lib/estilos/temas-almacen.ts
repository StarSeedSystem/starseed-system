/**
 * Los temas completos que la persona guardó o instaló (PRE1222). Viajan con la cuenta (`settings-sync`), así que todo lo
 * que se lee se vuelve a sanear: puede venir de otro aparato o de otra versión.
 */
import { MAX_TEMA_BYTES, PREFIJO_TEMA, VERSION_TEMA, sanearTema, type TemaPropio } from "./tema-completo";

export const CLAVE_TEMAS = "starseed.temas.v1";
export const EVENTO_TEMAS = "starseed:temas";
export const MAX_TEMAS = 30;
const VACIO: TemaPropio[] = [];
const ID_TEMA = /^tema-[a-z0-9-]{1,60}$/;

/** Los archivos públicos de la Biblioteca en la nube: lo único remoto que un fondo puede cargar. */
export function prefijosBiblioteca(): string[] {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  return base ? [`${base.replace(/\/+$/, "")}/storage/v1/object/public/os-files/`] : [];
}

export function crearIdTema(nombre: string, ahora = Date.now()): string {
  const base = nombre.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 36);
  return `${PREFIJO_TEMA}${base || "mio"}-${ahora.toString(36).slice(-6)}`;
}

/** Lee la lista guardada, saneada. Pura. */
export function leerLista(raw: string | null): TemaPropio[] {
  let v: unknown;
  try { v = JSON.parse(raw ?? "null"); } catch { return VACIO; }
  const temas = v && typeof v === "object" ? (v as { temas?: unknown }).temas : null;
  if (!Array.isArray(temas)) return VACIO;
  const biblioteca = prefijosBiblioteca();
  return temas.slice(0, MAX_TEMAS).flatMap((t: { id?: unknown; creado?: unknown } | null) => {
    if (typeof t?.id !== "string" || !ID_TEMA.test(t.id)) return [];
    const r = sanearTema({ v: VERSION_TEMA, ...t }, { id: t.id, creado: typeof t.creado === "string" ? t.creado : "", biblioteca });
    return r ? [r.tema] : [];
  });
}

let cache: { raw: string | null; temas: TemaPropio[] } = { raw: null, temas: VACIO };

export function leerTemas(): TemaPropio[] {
  if (typeof window === "undefined") return VACIO;
  const raw = window.localStorage.getItem(CLAVE_TEMAS);
  if (raw !== cache.raw) cache = { raw, temas: leerLista(raw) };
  return cache.temas;
}

export const temasEnServidor = (): TemaPropio[] => VACIO;

export function suscribirTemas(cb: () => void): () => void {
  const alAlmacen = (e: StorageEvent) => { if (e.key === CLAVE_TEMAS || e.key === null) cb(); };
  window.addEventListener(EVENTO_TEMAS, cb);
  window.addEventListener("storage", alAlmacen);
  return () => {
    window.removeEventListener(EVENTO_TEMAS, cb);
    window.removeEventListener("storage", alAlmacen);
  };
}

function guardar(temas: TemaPropio[]): boolean {
  try { window.localStorage.setItem(CLAVE_TEMAS, JSON.stringify({ v: 1, temas })); } catch { return false; }
  window.dispatchEvent(new Event(EVENTO_TEMAS));
  return true;
}

export type ResultadoGuardar = { ok: true } | { ok: false; motivo: string };

/** Añade un tema o reemplaza el que tenga su mismo id. */
export function guardarTema(t: TemaPropio): ResultadoGuardar {
  if (new TextEncoder().encode(JSON.stringify(t)).length > MAX_TEMA_BYTES) return { ok: false, motivo: "El tema pesa demasiado, casi siempre por la imagen del fondo o de los iconos." };
  const temas = leerTemas();
  const existe = temas.some((x) => x.id === t.id);
  if (!existe && temas.length >= MAX_TEMAS) return { ok: false, motivo: `Ya tienes ${MAX_TEMAS} temas guardados. Borra alguno para guardar otro.` };
  return guardar(existe ? temas.map((x) => (x.id === t.id ? t : x)) : [t, ...temas]) ? { ok: true } : { ok: false, motivo: "No queda sitio en este aparato para guardar el tema." };
}

export function borrarTema(id: string): boolean {
  return guardar(leerTemas().filter((t) => t.id !== id));
}
