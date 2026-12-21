// ════════════════════════════════════════════════════════════════
// StarSeed OS — Escritores de formatos de cursor del sistema (CUR1221D)
// ----------------------------------------------------------------
// .cur y .ani de Windows (PNG dentro, Vista en adelante), Xcursor de
// Linux (X11 y Wayland), .cape de Mousecape para macOS y un ZIP sin
// compresión para entregarlo todo junto. Módulo puro y determinista.
// ════════════════════════════════════════════════════════════════

import { bytesABase64, crc32 } from "@/lib/desktop/cursores/png";

/** Una imagen cuadrada del cursor: píxeles RGBA, su PNG y la punta. */
export interface ImagenCursor {
    lado: number;
    rgba: Uint8Array;
    png: Uint8Array;
    hx: number;
    hy: number;
}

function unir(partes: Uint8Array[]): Uint8Array {
    const total = new Uint8Array(partes.reduce((t, p) => t + p.length, 0));
    let o = 0;
    for (const p of partes) { total.set(p, o); o += p.length; }
    return total;
}

const texto = (s: string): Uint8Array => new TextEncoder().encode(s);

/* ─────────────────────────── .cur ─────────────────────────── */

/** Un .cur con una entrada PNG por tamaño (Windows elige la que va con su escala). */
export function escribirCur(imagenes: ImagenCursor[]): Uint8Array {
    const n = imagenes.length;
    const cab = new Uint8Array(6 + n * 16);
    const v = new DataView(cab.buffer);
    v.setUint16(2, 2, true);
    v.setUint16(4, n, true);
    let offset = cab.length;
    imagenes.forEach((im, i) => {
        const o = 6 + i * 16;
        cab[o] = im.lado >= 256 ? 0 : im.lado;
        cab[o + 1] = im.lado >= 256 ? 0 : im.lado;
        v.setUint16(o + 4, im.hx, true);
        v.setUint16(o + 6, im.hy, true);
        v.setUint32(o + 8, im.png.length, true);
        v.setUint32(o + 12, offset, true);
        offset += im.png.length;
    });
    return unir([cab, ...imagenes.map((im) => im.png)]);
}

/* ─────────────────────────── .ani ─────────────────────────── */

function trozoRiff(id: string, datos: Uint8Array): Uint8Array {
    const cab = new Uint8Array(8);
    cab.set(texto(id), 0);
    new DataView(cab.buffer).setUint32(4, datos.length, true);
    return datos.length & 1 ? unir([cab, datos, new Uint8Array(1)]) : unir([cab, datos]);
}

/** Un .ani: cada cuadro es un .cur completo; `jiffies` = 1/60 s por cuadro. */
export function escribirAni(cuadros: Uint8Array[], jiffies: number): Uint8Array {
    const anih = new Uint8Array(36);
    const v = new DataView(anih.buffer);
    v.setUint32(0, 36, true);
    v.setUint32(4, cuadros.length, true);
    v.setUint32(8, cuadros.length, true);
    v.setUint32(28, Math.max(1, Math.round(jiffies)), true);
    v.setUint32(32, 1, true); // AF_ICON: los cuadros son iconos/cursores
    const fram = unir([texto("fram"), ...cuadros.map((c) => trozoRiff("icon", c))]);
    const cuerpo = unir([texto("ACON"), trozoRiff("anih", anih), trozoRiff("LIST", fram)]);
    return trozoRiff("RIFF", cuerpo);
}

/* ─────────────────────────── Xcursor ─────────────────────────── */

const TIPO_IMAGEN_X = 0xfffd0002;

/**
 * Un archivo Xcursor. `cuadros` lleva, por tamaño nominal, sus cuadros en orden
 * (uno si no se anima). Píxeles ARGB premultiplicados, little-endian.
 */
export function escribirXcursor(cuadros: { imagen: ImagenCursor; msRetraso: number }[]): Uint8Array {
    const n = cuadros.length;
    const cab = new Uint8Array(16 + n * 12);
    const v = new DataView(cab.buffer);
    cab.set(texto("Xcur"), 0);
    v.setUint32(4, 16, true);
    v.setUint32(8, 0x00010000, true);
    v.setUint32(12, n, true);
    let pos = cab.length;
    const trozos = cuadros.map(({ imagen: im, msRetraso }, i) => {
        const t = new Uint8Array(36 + im.lado * im.lado * 4);
        const w = new DataView(t.buffer);
        w.setUint32(0, 36, true);
        w.setUint32(4, TIPO_IMAGEN_X, true);
        w.setUint32(8, im.lado, true);
        w.setUint32(12, 1, true);
        w.setUint32(16, im.lado, true);
        w.setUint32(20, im.lado, true);
        w.setUint32(24, im.hx, true);
        w.setUint32(28, im.hy, true);
        w.setUint32(32, Math.max(0, Math.round(msRetraso)), true);
        for (let p = 0; p < im.lado * im.lado; p++) {
            const a = im.rgba[p * 4 + 3];
            const o = 36 + p * 4;
            t[o] = Math.round((im.rgba[p * 4 + 2] * a) / 255);
            t[o + 1] = Math.round((im.rgba[p * 4 + 1] * a) / 255);
            t[o + 2] = Math.round((im.rgba[p * 4] * a) / 255);
            t[o + 3] = a;
        }
        const e = 16 + i * 12;
        v.setUint32(e, TIPO_IMAGEN_X, true);
        v.setUint32(e + 4, im.lado, true);
        v.setUint32(e + 8, pos, true);
        pos += t.length;
        return t;
    });
    return unir([cab, ...trozos]);
}

/* ─────────────────────────── .cape (Mousecape) ─────────────────────────── */

export interface CursorCape {
    /** Identificadores del sistema que usan este dibujo (p. ej. com.apple.coregraphics.Arrow). */
    ids: string[];
    /** Puntos (1x) de ancho y alto, y punta en puntos. */
    puntos: number;
    hx: number;
    hy: number;
    cuadros: number;
    segundosPorCuadro: number;
    /** PNG de cada escala (1x, 2x…): los cuadros van apilados en vertical. */
    representaciones: Uint8Array[];
}

const real = (n: number) => `<real>${Number.isInteger(n) ? n : n.toFixed(4)}</real>`;
const escaparXml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export function escribirCape(opc: { nombre: string; autor: string; identificador: string; cursores: CursorCape[] }): string {
    const cursores = opc.cursores.flatMap((c) => c.ids.map((id) =>
        `<key>${escaparXml(id)}</key><dict>`
        + `<key>FrameCount</key><integer>${c.cuadros}</integer>`
        + `<key>FrameDuration</key>${real(c.segundosPorCuadro)}`
        + `<key>HotSpotX</key>${real(c.hx)}<key>HotSpotY</key>${real(c.hy)}`
        + `<key>PointsHigh</key>${real(c.puntos)}<key>PointsWide</key>${real(c.puntos)}`
        + `<key>Representations</key><array>${c.representaciones.map((r) => `<data>${bytesABase64(r)}</data>`).join("")}</array>`
        + `</dict>`)).join("\n");
    return `<?xml version="1.0" encoding="UTF-8"?>\n`
        + `<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n`
        + `<plist version="1.0"><dict>\n`
        + `<key>Author</key><string>${escaparXml(opc.autor)}</string>\n`
        + `<key>CapeName</key><string>${escaparXml(opc.nombre)}</string>\n`
        + `<key>CapeVersion</key><real>1</real>\n<key>Cloud</key><false/>\n`
        + `<key>Cursors</key><dict>\n${cursores}\n</dict>\n`
        + `<key>HiDPI</key><true/>\n`
        + `<key>Identifier</key><string>${escaparXml(opc.identificador)}</string>\n`
        + `<key>MinimumVersion</key><real>2</real>\n<key>Version</key><real>2</real>\n`
        + `</dict></plist>\n`;
}

/** Apila cuadros RGBA del mismo lado en una sola tira vertical. */
export function apilarCuadros(cuadros: Uint8Array[]): Uint8Array {
    return unir(cuadros);
}

/* ─────────────────────────── ZIP ─────────────────────────── */

export interface ArchivoZip { ruta: string; datos: Uint8Array | string }

/** ZIP «almacenado» (sin compresión): lo abren Windows, macOS y Linux sin nada más. */
export function escribirZip(archivos: ArchivoZip[]): Uint8Array {
    const locales: Uint8Array[] = [];
    const centrales: Uint8Array[] = [];
    let offset = 0;
    const FECHA_DOS = ((2026 - 1980) << 9) | (12 << 5) | 21;
    for (const a of archivos) {
        const nombre = texto(a.ruta);
        const datos = typeof a.datos === "string" ? texto(a.datos) : a.datos;
        const crc = crc32(datos);
        const loc = new Uint8Array(30 + nombre.length);
        const l = new DataView(loc.buffer);
        l.setUint32(0, 0x04034b50, true);
        l.setUint16(4, 20, true);
        l.setUint16(6, 0x0800, true); // nombres en UTF-8
        l.setUint16(12, FECHA_DOS, true);
        l.setUint32(14, crc, true);
        l.setUint32(18, datos.length, true);
        l.setUint32(22, datos.length, true);
        l.setUint16(26, nombre.length, true);
        loc.set(nombre, 30);
        const cen = new Uint8Array(46 + nombre.length);
        const c = new DataView(cen.buffer);
        c.setUint32(0, 0x02014b50, true);
        c.setUint16(4, 20, true);
        c.setUint16(6, 20, true);
        c.setUint16(8, 0x0800, true);
        c.setUint16(14, FECHA_DOS, true);
        c.setUint32(16, crc, true);
        c.setUint32(20, datos.length, true);
        c.setUint32(24, datos.length, true);
        c.setUint16(28, nombre.length, true);
        c.setUint32(42, offset, true);
        cen.set(nombre, 46);
        locales.push(loc, datos);
        centrales.push(cen);
        offset += loc.length + datos.length;
    }
    const central = unir(centrales);
    const fin = new Uint8Array(22);
    const f = new DataView(fin.buffer);
    f.setUint32(0, 0x06054b50, true);
    f.setUint16(8, archivos.length, true);
    f.setUint16(10, archivos.length, true);
    f.setUint32(12, central.length, true);
    f.setUint32(16, offset, true);
    return unir([...locales, central, fin]);
}

/** Lee un ZIP almacenado (para las pruebas y para revisar un paquete). */
export function leerZip(b: Uint8Array): Map<string, Uint8Array> {
    const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
    const salida = new Map<string, Uint8Array>();
    let o = 0;
    const dec = new TextDecoder();
    while (o + 30 <= b.length && v.getUint32(o, true) === 0x04034b50) {
        const tam = v.getUint32(o + 18, true);
        const ln = v.getUint16(o + 26, true);
        const extra = v.getUint16(o + 28, true);
        const ruta = dec.decode(b.subarray(o + 30, o + 30 + ln));
        const desde = o + 30 + ln + extra;
        salida.set(ruta, b.subarray(desde, desde + tam));
        o = desde + tam;
    }
    return salida;
}
