/**
 * Lectores de archivos de cursor (CUR1221C). Entra un archivo NO confiable (de la Biblioteca,
 * de la Librería pública, de un disco o de una IA) y sale un cursor listo para pintar como
 * `cursor: url(...) x y` o nada:
 *
 *   · .svg            → `sanearSvg` (lista blanca, reconstruido) y sin piezas quitadas.
 *   · .png .gif .webp → se comprueban los bytes mágicos y las medidas.
 *   · .cur .ico       → el directorio ICO (el .cur guarda la punta en x/y); cada imagen es PNG o
 *                       un mapa de bits DIB (1, 4, 8, 24 o 32 bits + máscara AND) que se pasa a PNG.
 *   · .ani            → RIFF «ACON» de Windows: «anih» (pasos y velocidad en 1/60 s), «rate»,
 *                       «seq » y la lista «fram» de iconos; cada cuadro es un .cur.
 *   · .json           → el paquete `starseed.cursor` que exporta StarSeed (ver `paquete.ts`).
 *
 * Los navegadores no usan como cursor imágenes de más de 128 px; aquí se rechazan las de más de
 * 256 y la interfaz reduce las intermedias. Puro, sin DOM.
 */
import { sanearSvg } from "@/lib/dock/iconos/sanear-svg";
import { FIRMA_PNG, ascii, base64ABytes, bytesABase64, codificarPng, i32, u16, u32, u32be } from "./png";

export type FormatoCursor = "svg" | "png" | "gif" | "webp" | "cur" | "ico" | "ani";

/** Un cursor leído: una imagen (o una tira de cuadros) y su punta. */
export interface CursorLeido {
    nombre: string;
    formato: FormatoCursor;
    /** SVG saneado (sin width/height) cuando el formato es svg. */
    svg?: string;
    /** `data:image/png|gif|webp;base64,…` cuando es una imagen de píxeles. */
    imagen?: string;
    /** Cuadros de un cursor animado (data URLs PNG), con `imagen` = el primero. */
    frames?: string[];
    msPorFrame?: number;
    ancho: number;
    alto: number;
    /** La punta: el píxel que hace clic. */
    hx: number;
    hy: number;
    avisos: string[];
}

export type LecturaCursor = { ok: true; cursor: CursorLeido } | { ok: false; motivo: string };

export const MAX_ARCHIVO_BYTES = 512 * 1024;
export const MAX_LADO = 256;
/** Lo más grande que los navegadores aceptan como cursor. */
export const LADO_NAVEGADOR = 128;
export const MAX_FRAMES = 32;
export const LADO_SVG_DEFECTO = 32;

const fallo = (motivo: string): LecturaCursor => ({ ok: false, motivo });

function empiezaCon(b: Uint8Array, firma: readonly number[]): boolean {
    return b.length >= firma.length && firma.every((x, i) => b[i] === x);
}

/** El formato por el contenido (no por la extensión, que puede mentir). */
export function detectarFormato(b: Uint8Array): FormatoCursor | null {
    if (empiezaCon(b, FIRMA_PNG)) return "png";
    if (b.length >= 6 && (ascii(b, 0, 6) === "GIF87a" || ascii(b, 0, 6) === "GIF89a")) return "gif";
    if (b.length >= 12 && ascii(b, 0, 4) === "RIFF" && ascii(b, 8, 4) === "WEBP") return "webp";
    if (b.length >= 12 && ascii(b, 0, 4) === "RIFF" && ascii(b, 8, 4) === "ACON") return "ani";
    if (b.length >= 6 && u16(b, 0) === 0 && (u16(b, 2) === 1 || u16(b, 2) === 2) && u16(b, 4) > 0) return u16(b, 2) === 2 ? "cur" : "ico";
    const inicio = new TextDecoder("utf-8", { fatal: false }).decode(b.subarray(0, 2048));
    if (/<svg[\s/>]/i.test(inicio)) return "svg";
    return null;
}

/** Ancho y alto de un PNG, GIF o WebP; `null` si la cabecera no cuadra. */
export function medidasImagen(b: Uint8Array, formato: "png" | "gif" | "webp"): { ancho: number; alto: number } | null {
    if (formato === "png") {
        if (b.length < 24 || ascii(b, 12, 4) !== "IHDR") return null;
        return { ancho: u32be(b, 16), alto: u32be(b, 20) };
    }
    if (formato === "gif") return b.length >= 10 ? { ancho: u16(b, 6), alto: u16(b, 8) } : null;
    if (b.length < 30) return null;
    const tipo = ascii(b, 12, 4);
    if (tipo === "VP8X") return { ancho: 1 + (b[24] | (b[25] << 8) | (b[26] << 16)), alto: 1 + (b[27] | (b[28] << 8) | (b[29] << 16)) };
    if (tipo === "VP8 ") return { ancho: u16(b, 26) & 0x3fff, alto: u16(b, 28) & 0x3fff };
    if (tipo === "VP8L") {
        const bits = u32(b, 21);
        return { ancho: (bits & 0x3fff) + 1, alto: ((bits >>> 14) & 0x3fff) + 1 };
    }
    return null;
}

const MIME: Record<"png" | "gif" | "webp", string> = { png: "image/png", gif: "image/gif", webp: "image/webp" };

export function dataUrlDe(b: Uint8Array, formato: "png" | "gif" | "webp"): string {
    return `data:${MIME[formato]};base64,${bytesABase64(b)}`;
}

/**
 * Comprueba un data URL de imagen que llega de fuera (paquete, Biblioteca, almacén de otra
 * neurona): mime permitido, base64 válido y bytes mágicos del mismo formato. Devuelve sus medidas.
 */
export function validarDataUrl(url: unknown): { formato: "png" | "gif" | "webp"; ancho: number; alto: number } | null {
    if (typeof url !== "string" || url.length > MAX_ARCHIVO_BYTES * 1.4) return null;
    const m = /^data:image\/(png|gif|webp);base64,([A-Za-z0-9+/=]+)$/.exec(url);
    if (!m) return null;
    const bytes = base64ABytes(m[2]);
    const formato = m[1] as "png" | "gif" | "webp";
    if (!bytes || detectarFormato(bytes) !== formato) return null;
    const med = medidasImagen(bytes, formato);
    if (!med || med.ancho < 1 || med.alto < 1 || med.ancho > MAX_LADO || med.alto > MAX_LADO) return null;
    return { formato, ...med };
}

/* ─────────────────────────── ICO / CUR ─────────────────────────── */

interface Entrada { ancho: number; alto: number; bits: number; hx: number; hy: number; tam: number; offset: number }

/** Convierte una imagen DIB de icono (sin cabecera de archivo) en RGBA. */
function dibARgba(b: Uint8Array, o: number, tam: number): { ancho: number; alto: number; rgba: Uint8Array } | null {
    if (o + 40 > b.length || u32(b, o) < 40) return null;
    const cab = u32(b, o);
    const ancho = i32(b, o + 4);
    const altoDoble = i32(b, o + 8);
    const bits = u16(b, o + 14);
    const compresion = u32(b, o + 16);
    let usados = u32(b, o + 32);
    const alto = Math.abs(altoDoble) / 2;
    if (ancho < 1 || ancho > MAX_LADO || alto < 1 || alto > MAX_LADO || !Number.isInteger(alto)) return null;
    if (compresion !== 0 || ![1, 4, 8, 24, 32].includes(bits)) return null;
    if (bits <= 8 && (usados === 0 || usados > 1 << bits)) usados = 1 << bits;
    const paleta = o + cab;
    const nPaleta = bits <= 8 ? usados : 0;
    const xor = paleta + nPaleta * 4;
    const filaXor = Math.ceil((ancho * bits) / 32) * 4;
    const and = xor + filaXor * alto;
    const filaAnd = Math.ceil(ancho / 32) * 4;
    const fin = Math.min(b.length, o + tam);
    if (xor + filaXor * alto > fin) return null;
    const tieneAnd = and + filaAnd * alto <= fin;
    const rgba = new Uint8Array(ancho * alto * 4);
    let algunAlfa = false;
    for (let y = 0; y < alto; y++) {
        const fila = xor + (alto - 1 - y) * filaXor; // de abajo arriba
        for (let x = 0; x < ancho; x++) {
            const d = (y * ancho + x) * 4;
            let r = 0, g = 0, bl = 0, a = 255;
            if (bits === 32) { bl = b[fila + x * 4]; g = b[fila + x * 4 + 1]; r = b[fila + x * 4 + 2]; a = b[fila + x * 4 + 3]; if (a) algunAlfa = true; }
            else if (bits === 24) { bl = b[fila + x * 3]; g = b[fila + x * 3 + 1]; r = b[fila + x * 3 + 2]; }
            else {
                const porByte = 8 / bits;
                const byte = b[fila + Math.floor(x / porByte)];
                const desplaz = 8 - bits * (1 + (x % porByte));
                const idx = (byte >> desplaz) & ((1 << bits) - 1);
                const p = paleta + idx * 4;
                bl = b[p]; g = b[p + 1]; r = b[p + 2];
            }
            rgba[d] = r; rgba[d + 1] = g; rgba[d + 2] = bl; rgba[d + 3] = a;
        }
    }
    // Sin alfa propio (o con alfa vacío): la máscara AND dice qué es transparente.
    if ((bits !== 32 || !algunAlfa) && tieneAnd) {
        for (let y = 0; y < alto; y++) {
            const fila = and + (alto - 1 - y) * filaAnd;
            for (let x = 0; x < ancho; x++) {
                const transparente = (b[fila + (x >> 3)] >> (7 - (x & 7))) & 1;
                rgba[(y * ancho + x) * 4 + 3] = transparente ? 0 : 255;
            }
        }
    }
    return { ancho, alto, rgba };
}

/** Elige la imagen del directorio que mejor sirve de cursor: la mayor de ≤ 64 px, con más color. */
function elegirEntrada(es: Entrada[]): Entrada {
    const puntua = (e: Entrada) => (e.ancho <= 64 ? 10000 : 0) + (e.ancho <= 64 ? e.ancho : -e.ancho) * 10 + e.bits;
    return [...es].sort((a, b) => puntua(b) - puntua(a))[0];
}

/** Lee un .cur o .ico: la mejor imagen como PNG y, en un .cur, su punta. */
export function leerIco(b: Uint8Array): { png: Uint8Array; ancho: number; alto: number; hx: number; hy: number } | null {
    if (b.length < 6 || u16(b, 0) !== 0) return null;
    const tipo = u16(b, 2);
    const n = u16(b, 4);
    if ((tipo !== 1 && tipo !== 2) || n < 1 || n > 64 || 6 + n * 16 > b.length) return null;
    const entradas: Entrada[] = [];
    for (let i = 0; i < n; i++) {
        const o = 6 + i * 16;
        const e: Entrada = {
            ancho: b[o] || 256, alto: b[o + 1] || 256,
            bits: tipo === 1 ? u16(b, o + 6) : 32,
            hx: tipo === 2 ? u16(b, o + 4) : 0, hy: tipo === 2 ? u16(b, o + 6) : 0,
            tam: u32(b, o + 8), offset: u32(b, o + 12),
        };
        if (e.offset + Math.min(e.tam, 8) <= b.length && e.tam > 0) entradas.push(e);
    }
    if (!entradas.length) return null;
    const e = elegirEntrada(entradas);
    const datos = b.subarray(e.offset, Math.min(b.length, e.offset + e.tam));
    if (empiezaCon(datos, FIRMA_PNG)) {
        const med = medidasImagen(datos, "png");
        if (!med || med.ancho > MAX_LADO || med.alto > MAX_LADO) return null;
        return { png: datos.slice(), ancho: med.ancho, alto: med.alto, hx: e.hx, hy: e.hy };
    }
    const dib = dibARgba(b, e.offset, e.tam);
    if (!dib) return null;
    return { png: codificarPng(dib.ancho, dib.alto, dib.rgba), ancho: dib.ancho, alto: dib.alto, hx: e.hx, hy: e.hy };
}

/* ─────────────────────────── ANI ─────────────────────────── */

interface Ani { frames: Uint8Array[]; pasos: number; jiffies: number; rate?: number[]; seq?: number[] }

function leerRiffAni(b: Uint8Array): Ani | null {
    const fin = Math.min(b.length, 8 + u32(b, 4));
    const ani: Ani = { frames: [], pasos: 0, jiffies: 6 };
    const recorrer = (desde: number, hasta: number, enFram: boolean): void => {
        let o = desde;
        while (o + 8 <= hasta) {
            const id = ascii(b, o, 4);
            const tam = u32(b, o + 4);
            const datos = o + 8;
            if (datos + tam > hasta) break;
            if (enFram && id === "icon") ani.frames.push(b.subarray(datos, datos + tam));
            else if (id === "anih" && tam >= 36) { ani.pasos = u32(b, datos + 8); ani.jiffies = u32(b, datos + 28) || 6; }
            else if (id === "rate") ani.rate = Array.from({ length: Math.floor(tam / 4) }, (_, i) => u32(b, datos + i * 4));
            else if (id === "seq ") ani.seq = Array.from({ length: Math.floor(tam / 4) }, (_, i) => u32(b, datos + i * 4));
            else if (id === "LIST" && tam >= 4 && ascii(b, datos, 4) === "fram") recorrer(datos + 4, datos + tam, true);
            o = datos + tam + (tam & 1);
            if (ani.frames.length > MAX_FRAMES * 2) break;
        }
    };
    recorrer(12, fin, false);
    return ani.frames.length ? ani : null;
}

/* ─────────────────────────── Entrada principal ─────────────────────────── */

function nombreDe(archivo: string): string {
    const base = archivo.split(/[\\/]/).pop() ?? "";
    return base.replace(/\.[A-Za-z0-9]{1,5}$/, "").replace(/[_-]+/g, " ").trim().slice(0, 60) || "Mi cursor";
}

const acotar = (n: number, max: number) => Math.max(0, Math.min(max - 1, Math.round(n)));

/** Lee un archivo de cursor de cualquiera de los formatos soportados. Nunca lanza. */
export function leerArchivoCursor(bytes: Uint8Array, archivo: string): LecturaCursor {
    try {
        if (!bytes.length) return fallo("El archivo está vacío.");
        if (bytes.length > MAX_ARCHIVO_BYTES) return fallo(`El archivo pesa más de ${MAX_ARCHIVO_BYTES / 1024} KB; un cursor no necesita tanto.`);
        const formato = detectarFormato(bytes);
        const nombre = nombreDe(archivo);
        if (!formato) return fallo("No reconozco ese archivo como cursor. Sirven .cur, .ani, .ico, .svg, .png, .gif, .webp o un paquete .starseed-cursor.json.");
        const avisos: string[] = [];
        if (formato === "svg") {
            const r = sanearSvg(new TextDecoder().decode(bytes), { prefijoId: "cur", maxCaracteres: 24000 });
            if (!r.ok) return fallo(r.motivos[0] ?? "No pude leer ese SVG.");
            if (r.quitados > 0) avisos.push(`El filtro de seguridad quitó ${r.quitados} pieza(s) del SVG.`);
            return { ok: true, cursor: { nombre, formato, svg: r.svg, ancho: LADO_SVG_DEFECTO, alto: LADO_SVG_DEFECTO, hx: 0, hy: 0, avisos } };
        }
        if (formato === "png" || formato === "gif" || formato === "webp") {
            const med = medidasImagen(bytes, formato);
            if (!med) return fallo("La imagen está dañada o cortada.");
            if (med.ancho > MAX_LADO || med.alto > MAX_LADO) return fallo(`La imagen mide ${med.ancho}×${med.alto}; para un cursor, como mucho ${MAX_LADO} px.`);
            if (formato === "gif") avisos.push("Los navegadores muestran solo el primer cuadro de un GIF como cursor; para animarlo usa un .ani.");
            return { ok: true, cursor: { nombre, formato, imagen: dataUrlDe(bytes, formato), ancho: med.ancho, alto: med.alto, hx: 0, hy: 0, avisos } };
        }
        if (formato === "cur" || formato === "ico") {
            const ico = leerIco(bytes);
            if (!ico) return fallo("El archivo de cursor está dañado o usa un formato de imagen que no conozco.");
            return { ok: true, cursor: { nombre, formato, imagen: dataUrlDe(ico.png, "png"), ancho: ico.ancho, alto: ico.alto, hx: acotar(ico.hx, ico.ancho), hy: acotar(ico.hy, ico.alto), avisos } };
        }
        // .ani
        const ani = leerRiffAni(bytes);
        if (!ani) return fallo("El cursor animado no trae cuadros que pueda leer.");
        const cuadros = ani.frames.map((f) => leerIco(f));
        const orden = (ani.seq?.length ? ani.seq : cuadros.map((_, i) => i)).filter((i) => i < cuadros.length && cuadros[i]);
        if (!orden.length) return fallo("Ninguno de los cuadros del cursor animado se pudo leer.");
        const primero = cuadros[orden[0]]!;
        const frames: string[] = [];
        for (const i of orden.slice(0, MAX_FRAMES)) frames.push(dataUrlDe(cuadros[i]!.png, "png"));
        if (orden.length > MAX_FRAMES) avisos.push(`Tenía ${orden.length} pasos; se usan los ${MAX_FRAMES} primeros.`);
        const jiffies = ani.rate?.[0] || ani.jiffies || 6;
        const msPorFrame = Math.max(30, Math.min(2000, Math.round((jiffies * 1000) / 60)));
        return {
            ok: true,
            cursor: {
                nombre, formato, imagen: frames[0], frames: frames.length > 1 ? frames : undefined, msPorFrame: frames.length > 1 ? msPorFrame : undefined,
                ancho: primero.ancho, alto: primero.alto, hx: acotar(primero.hx, primero.ancho), hy: acotar(primero.hy, primero.alto), avisos,
            },
        };
    } catch {
        return fallo("No pude leer ese archivo.");
    }
}
