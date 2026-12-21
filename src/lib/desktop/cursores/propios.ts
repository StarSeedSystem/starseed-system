// ════════════════════════════════════════════════════════════════
// StarSeed OS — Cursores propios (CUR1221C)
// ----------------------------------------------------------------
// Los cursores que la persona trae (archivo .cur/.ani/.svg/.png, Biblioteca,
// Librería pública) o diseña (Astraura, Protomolécula, editor universal), en
// `starseed.cursores.propios.v1` (sincronizada con la cuenta). Se eligen como
// `propio-<id>` en el mismo sitio que los demás cursores (cursor-fx).
// También el paquete `starseed.cursor` para guardar, compartir y exportar:
//   { formato: "starseed.cursor", version: 1, nombre, autor?, licencia?,
//     cursor?: { svg? | imagen?, frames?, msPorFrame?, ancho, alto, hx, hy },
//     ajustes?: Partial<AjustesCursor>, click? }
// Un paquete con `ajustes` es un preajuste del cursor StarSeed (tamaño, aura…).
// Todo lo que entra se vuelve a validar al leerse: nada llega al CSS sin pasar
// por `sanearSvg` o por la comprobación de bytes de `validarDataUrl`.
// ════════════════════════════════════════════════════════════════

import { useSyncExternalStore } from "react";
import { sanearSvg, svgADataUrl } from "@/lib/dock/iconos/sanear-svg";
import { TAMANO_MAX, TAMANO_MIN, colorValido, type AjustesCursor, type AccionClicCentral } from "@/lib/desktop/cursor-ajustes";
import { LADO_NAVEGADOR, MAX_FRAMES, MAX_LADO, leerArchivoCursor, validarDataUrl, type CursorLeido, type FormatoCursor } from "./formatos";

export type OrigenCursor = "archivo" | "biblioteca" | "libreria" | "astraura" | "protomolecula" | "editor";
const ORIGENES: readonly OrigenCursor[] = ["archivo", "biblioteca", "libreria", "astraura", "protomolecula", "editor"];

export interface CursorPropio {
    id: string;
    nombre: string;
    formato: FormatoCursor;
    svg?: string;
    imagen?: string;
    frames?: string[];
    msPorFrame?: number;
    ancho: number;
    alto: number;
    hx: number;
    hy: number;
    origen: OrigenCursor;
    autor?: string;
    licencia?: string;
    creado: string;
}

export const CLAVE_CURSORES_PROPIOS = "starseed.cursores.propios.v1";
export const EVENTO_CURSORES_PROPIOS = "starseed:cursores-propios";
export const PREFIJO_PROPIO = "propio-" as const;
export const MAX_PROPIOS = 16;
/** Tope por cursor (JSON): un .ani de 32 cuadros de 32 px cabe de sobra. */
export const MAX_CARACTERES_CURSOR = 200_000;
export const FORMATO_PAQUETE = "starseed.cursor" as const;
export const MIME_PAQUETE = "application/vnd.starseed.cursor+json";
export const EXTENSION_PAQUETE = ".starseed-cursor.json";
export const ETIQUETA_BIBLIOTECA = "starseed-cursores";

export type Resultado<T = object> = ({ ok: true } & T) | { ok: false; motivo: string };
const mal = (motivo: string): { ok: false; motivo: string } => ({ ok: false, motivo });

const ID_VALIDO = /^[A-Za-z0-9_-]{1,40}$/;
const FORMATOS: readonly FormatoCursor[] = ["svg", "png", "gif", "webp", "cur", "ico", "ani"];

export function nuevoIdCursor(): string {
    const azar = typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID().slice(0, 8) : Math.random().toString(36).slice(2, 10);
    return `${Date.now().toString(36)}${azar}`.replace(/[^A-Za-z0-9]/g, "").slice(0, 24);
}

export const opcionDePropio = (id: string): `propio-${string}` => `${PREFIJO_PROPIO}${id}`;
export function idDePropio(opcion: unknown): string | null {
    if (typeof opcion !== "string" || !opcion.startsWith(PREFIJO_PROPIO)) return null;
    const id = opcion.slice(PREFIJO_PROPIO.length);
    return ID_VALIDO.test(id) ? id : null;
}

const entero = (n: unknown, min: number, max: number): number | null =>
    typeof n === "number" && Number.isFinite(n) && n >= min && n <= max ? Math.round(n) : null;
const texto = (s: unknown, max: number): string | undefined =>
    typeof s === "string" && s.trim() ? s.replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, max) : undefined;

/** La imagen de un cursor (svg o píxeles), vuelta a validar. `null` si algo no cuadra. */
function imagenValida(x: Record<string, unknown>): Pick<CursorPropio, "svg" | "imagen" | "frames" | "msPorFrame"> | null {
    if (typeof x.svg === "string") {
        const r = sanearSvg(x.svg, { prefijoId: "cur", maxCaracteres: 24000 });
        return r.ok && r.quitados === 0 ? { svg: r.svg } : null;
    }
    if (!validarDataUrl(x.imagen)) return null;
    const salida: Pick<CursorPropio, "imagen" | "frames" | "msPorFrame"> = { imagen: x.imagen as string };
    if (x.frames !== undefined) {
        if (!Array.isArray(x.frames) || x.frames.length < 2 || x.frames.length > MAX_FRAMES || !x.frames.every((f) => validarDataUrl(f))) return null;
        salida.frames = x.frames as string[];
        salida.msPorFrame = entero(x.msPorFrame, 30, 2000) ?? 100;
    }
    return salida;
}

/** Valida un cursor propio que llega del almacén, de otra neurona o de un paquete. */
export function validarPropio(entrada: unknown): CursorPropio | null {
    if (!entrada || typeof entrada !== "object") return null;
    const x = entrada as Record<string, unknown>;
    if (typeof x.id !== "string" || !ID_VALIDO.test(x.id)) return null;
    const nombre = texto(x.nombre, 60);
    const ancho = entero(x.ancho, 1, MAX_LADO), alto = entero(x.alto, 1, MAX_LADO);
    if (!nombre || !ancho || !alto) return null;
    const hx = entero(x.hx, 0, ancho - 1) ?? 0, hy = entero(x.hy, 0, alto - 1) ?? 0;
    const formato = FORMATOS.includes(x.formato as FormatoCursor) ? (x.formato as FormatoCursor) : null;
    const origen = ORIGENES.includes(x.origen as OrigenCursor) ? (x.origen as OrigenCursor) : "archivo";
    if (!formato) return null;
    const img = imagenValida(x);
    if (!img) return null;
    const c: CursorPropio = { id: x.id, nombre, formato, ...img, ancho, alto, hx, hy, origen, creado: typeof x.creado === "string" ? x.creado.slice(0, 40) : new Date(0).toISOString() };
    const autor = texto(x.autor, 80), licencia = texto(x.licencia, 40);
    if (autor) c.autor = autor;
    if (licencia) c.licencia = licencia;
    return JSON.stringify(c).length <= MAX_CARACTERES_CURSOR ? c : null;
}

/** Lee la lista guardada (texto JSON o ya parseada), descartando lo que no valide. */
export function leerListaPropios(entrada: unknown): CursorPropio[] {
    let bruto = entrada;
    if (typeof entrada === "string") { try { bruto = JSON.parse(entrada); } catch { return []; } }
    const lista = Array.isArray(bruto) ? bruto : (bruto as { cursores?: unknown })?.cursores;
    if (!Array.isArray(lista)) return [];
    const vistos = new Set<string>();
    const salida: CursorPropio[] = [];
    for (const item of lista.slice(0, MAX_PROPIOS * 2)) {
        const c = validarPropio(item);
        if (c && !vistos.has(c.id)) { vistos.add(c.id); salida.push(c); }
        if (salida.length >= MAX_PROPIOS) break;
    }
    return salida;
}

/** Un cursor leído de un archivo pasa a cursor propio con un id nuevo. */
export function propioDesdeLeido(l: CursorLeido, origen: OrigenCursor, extra: { autor?: string; licencia?: string; id?: string } = {}): CursorPropio {
    const c: CursorPropio = {
        id: extra.id ?? nuevoIdCursor(), nombre: l.nombre, formato: l.formato, ancho: l.ancho, alto: l.alto, hx: l.hx, hy: l.hy,
        origen, creado: new Date().toISOString(),
    };
    if (l.svg) c.svg = l.svg;
    if (l.imagen) c.imagen = l.imagen;
    if (l.frames) { c.frames = l.frames; c.msPorFrame = l.msPorFrame ?? 100; }
    if (extra.autor) c.autor = extra.autor;
    if (extra.licencia) c.licencia = extra.licencia;
    return c;
}

/** ¿Hace falta reducir la imagen para que el navegador la acepte como cursor? */
export const necesitaReducir = (c: Pick<CursorPropio, "svg" | "ancho" | "alto">): boolean =>
    !c.svg && (c.ancho > LADO_NAVEGADOR || c.alto > LADO_NAVEGADOR);

/* ─────────────────────────── Pintar ─────────────────────────── */

/** La imagen (data URL) de un cursor propio, en el cuadro pedido. */
export function uriDePropio(c: CursorPropio, cuadro = 0): string {
    if (c.svg) return svgADataUrl(c.svg.replace(/^<svg /, `<svg width="${c.ancho}" height="${c.alto}" `));
    if (c.frames?.length) return c.frames[((cuadro % c.frames.length) + c.frames.length) % c.frames.length];
    return c.imagen ?? "";
}

/** El valor CSS `cursor` de un cursor propio (con la punta). */
export function cssDePropio(c: CursorPropio, cuadro = 0): string {
    return `url("${uriDePropio(c, cuadro)}") ${c.hx} ${c.hy}, auto`;
}

/* ─────────────────────────── Paquete ─────────────────────────── */

export interface PresetStarseed {
    ajustes: Partial<AjustesCursor>;
    click?: string;
}

export interface PaqueteCursor {
    formato: typeof FORMATO_PAQUETE;
    version: 1;
    nombre: string;
    autor?: string;
    licencia?: string;
    cursor?: Omit<CursorPropio, "id" | "nombre" | "origen" | "creado" | "autor" | "licencia">;
    ajustes?: Partial<AjustesCursor>;
    click?: string;
}

export function paqueteDeCursor(c: CursorPropio): PaqueteCursor {
    const { id: _i, nombre, origen: _o, creado: _c, autor, licencia, ...cursor } = c;
    void _i; void _o; void _c;
    return { formato: FORMATO_PAQUETE, version: 1, nombre, ...(autor ? { autor } : {}), ...(licencia ? { licencia } : {}), cursor };
}

export function paqueteDePreset(nombre: string, preset: PresetStarseed, meta: { autor?: string; licencia?: string } = {}): PaqueteCursor {
    return { formato: FORMATO_PAQUETE, version: 1, nombre: nombre.slice(0, 60) || "Mi cursor StarSeed", ...meta, ajustes: sanearAjustes(preset.ajustes), ...(preset.click ? { click: preset.click } : {}) };
}

export const paqueteATexto = (p: PaqueteCursor): string => JSON.stringify(p, null, 1);

const CLICS = ["none", "parpadeo", "liquid-ripple", "star-burst", "neon-bubble"];
const ACCIONES: readonly AccionClicCentral[] = ["ninguna", "astraura", "protomolecula", "editor", "buscar", "captura"];

/** Solo las claves conocidas y con valores en rango. */
export function sanearAjustes(x: unknown): Partial<AjustesCursor> {
    const a = (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
    const s: Partial<AjustesCursor> = {};
    const t = entero(a.tamano, TAMANO_MIN, TAMANO_MAX);
    if (t !== null) s.tamano = t;
    const aura = colorValido(a.aura);
    if (aura) s.aura = aura;
    for (const k of ["mirada", "estados", "parpadeoOcioso", "agitar"] as const) if (typeof a[k] === "boolean") s[k] = a[k] as boolean;
    if (ACCIONES.includes(a.clicCentral as AccionClicCentral)) s.clicCentral = a.clicCentral as AccionClicCentral;
    return s;
}

export type LecturaPaquete =
    | { ok: true; tipo: "cursor"; cursor: CursorPropio; nombre: string }
    | { ok: true; tipo: "preset"; preset: PresetStarseed; nombre: string; autor?: string; licencia?: string }
    | { ok: false; motivo: string };

/** Lee un paquete `starseed.cursor` (texto u objeto). El cursor sale con un id nuevo. */
export function leerPaquete(entrada: unknown, origen: OrigenCursor = "archivo"): LecturaPaquete {
    let x = entrada;
    if (typeof entrada === "string") {
        if (entrada.length > MAX_CARACTERES_CURSOR * 1.2) return mal("El paquete es demasiado grande.");
        try { x = JSON.parse(entrada); } catch { return mal("El paquete no es JSON válido."); }
    }
    const p = x as Partial<PaqueteCursor> | null;
    if (!p || p.formato !== FORMATO_PAQUETE) return mal("No es un paquete de cursor de StarSeed.");
    if (p.version !== 1) return mal("Ese paquete es de una versión de StarSeed más nueva; actualiza para usarlo.");
    const nombre = texto(p.nombre, 60) ?? "Cursor compartido";
    const autor = texto(p.autor, 80), licencia = texto(p.licencia, 40);
    if (p.cursor) {
        const c = validarPropio({ ...p.cursor, id: nuevoIdCursor(), nombre, origen, creado: new Date().toISOString(), autor, licencia });
        return c ? { ok: true, tipo: "cursor", cursor: c, nombre } : mal("La imagen del cursor no pasó la comprobación de seguridad.");
    }
    if (p.ajustes) {
        const ajustes = sanearAjustes(p.ajustes);
        if (!Object.keys(ajustes).length) return mal("El preajuste no trae ningún ajuste válido.");
        const click = CLICS.includes(p.click as string) ? (p.click as string) : undefined;
        return { ok: true, tipo: "preset", preset: { ajustes, ...(click ? { click } : {}) }, nombre, ...(autor ? { autor } : {}), ...(licencia ? { licencia } : {}) };
    }
    return mal("El paquete no trae ni cursor ni ajustes.");
}

/** Importa cualquier archivo: paquete JSON de StarSeed o un archivo de cursor. */
export function importarArchivo(bytes: Uint8Array, archivo: string, origen: OrigenCursor = "archivo"): LecturaPaquete & { avisos?: string[] } {
    const primero = bytes.find((b) => b > 32);
    if (primero === 0x7b /* { */) return leerPaquete(new TextDecoder().decode(bytes), origen);
    const l = leerArchivoCursor(bytes, archivo);
    if (!l.ok) return l;
    return { ok: true, tipo: "cursor", cursor: propioDesdeLeido(l.cursor, origen), nombre: l.cursor.nombre, avisos: l.cursor.avisos };
}


/* ─────────────────────────── Almacén ─────────────────────────── */

function enCliente(): boolean {
    return typeof window !== "undefined" && typeof localStorage !== "undefined";
}

const VACIA: CursorPropio[] = [];
let cache: { raw: string; valor: CursorPropio[] } = { raw: "", valor: VACIA };

export function listarCursoresPropios(): CursorPropio[] {
    if (!enCliente()) return VACIA;
    let raw = "";
    try { raw = localStorage.getItem(CLAVE_CURSORES_PROPIOS) ?? ""; } catch { raw = ""; }
    if (raw === cache.raw) return cache.valor;
    cache = { raw, valor: raw ? leerListaPropios(raw) : VACIA };
    return cache.valor;
}

function escribir(lista: CursorPropio[]): Resultado {
    try {
        localStorage.setItem(CLAVE_CURSORES_PROPIOS, JSON.stringify(lista));
    } catch {
        return mal("No queda espacio en este navegador para más cursores; borra alguno.");
    }
    try { window.dispatchEvent(new Event(EVENTO_CURSORES_PROPIOS)); } catch { /* noop */ }
    return { ok: true };
}

/** Guarda (o reemplaza por id) un cursor propio. */
export function guardarCursorPropio(c: CursorPropio): Resultado<{ id: string }> {
    if (!enCliente()) return mal("Los cursores se guardan desde el navegador.");
    const limpio = validarPropio(c);
    if (!limpio) return mal("Ese cursor no pasó la comprobación de seguridad o es demasiado grande.");
    if (necesitaReducir(limpio)) return mal(`El cursor mide ${limpio.ancho}×${limpio.alto}; los navegadores solo aceptan hasta ${LADO_NAVEGADOR} px.`);
    const actuales = listarCursoresPropios().filter((x) => x.id !== limpio.id);
    if (actuales.length >= MAX_PROPIOS) return mal(`Ya tienes ${MAX_PROPIOS} cursores propios; borra alguno para añadir otro.`);
    const r = escribir([...actuales, limpio]);
    return r.ok ? { ok: true, id: limpio.id } : r;
}

export function borrarCursorPropio(id: string): Resultado {
    if (!enCliente()) return mal("Los cursores se borran desde el navegador.");
    const actuales = listarCursoresPropios();
    const resto = actuales.filter((x) => x.id !== id);
    if (resto.length === actuales.length) return mal("No hay ningún cursor propio con ese id.");
    return escribir(resto);
}

export function cursorPropioPorId(id: string | null): CursorPropio | null {
    if (!id) return null;
    return listarCursoresPropios().find((c) => c.id === id) ?? null;
}

function suscribir(cb: () => void): () => void {
    if (!enCliente()) return () => { };
    const alAlmacen = (e: StorageEvent) => { if (e.key === CLAVE_CURSORES_PROPIOS || e.key === null) cb(); };
    window.addEventListener(EVENTO_CURSORES_PROPIOS, cb);
    window.addEventListener("storage", alAlmacen);
    return () => {
        window.removeEventListener(EVENTO_CURSORES_PROPIOS, cb);
        window.removeEventListener("storage", alAlmacen);
    };
}

export function useCursoresPropios(): CursorPropio[] {
    return useSyncExternalStore(suscribir, listarCursoresPropios, () => VACIA);
}
