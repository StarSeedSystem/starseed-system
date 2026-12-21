/**
 * Utilidades binarias puras para los cursores propios (CUR1221C): base64 sin `btoa`, lectura
 * de enteros little/big endian y un codificador PNG mínimo (RGBA de 8 bits, zlib «stored», sin
 * compresión) para convertir los mapas de bits de un .cur/.ani en algo que el navegador pinte
 * como cursor CSS. Sin DOM ni `node:*`: corre igual en el navegador, el servidor y las pruebas.
 */

const ALFABETO = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

export function bytesABase64(b: Uint8Array): string {
    let s = "";
    let i = 0;
    for (; i + 2 < b.length; i += 3) {
        const n = (b[i] << 16) | (b[i + 1] << 8) | b[i + 2];
        s += ALFABETO[(n >> 18) & 63] + ALFABETO[(n >> 12) & 63] + ALFABETO[(n >> 6) & 63] + ALFABETO[n & 63];
    }
    const resto = b.length - i;
    if (resto === 1) {
        const n = b[i] << 16;
        s += ALFABETO[(n >> 18) & 63] + ALFABETO[(n >> 12) & 63] + "==";
    } else if (resto === 2) {
        const n = (b[i] << 16) | (b[i + 1] << 8);
        s += ALFABETO[(n >> 18) & 63] + ALFABETO[(n >> 12) & 63] + ALFABETO[(n >> 6) & 63] + "=";
    }
    return s;
}

const INVERSO: Record<string, number> = Object.fromEntries([...ALFABETO].map((c, i) => [c, i]));

/** Decodifica base64; `null` si trae caracteres fuera del alfabeto. */
export function base64ABytes(texto: string): Uint8Array | null {
    const limpio = texto.replace(/\s+/g, "").replace(/=+$/, "");
    if (!/^[A-Za-z0-9+/]*$/.test(limpio) || limpio.length % 4 === 1) return null;
    const salida = new Uint8Array(Math.floor((limpio.length * 3) / 4));
    let j = 0;
    for (let i = 0; i < limpio.length; i += 4) {
        const a = INVERSO[limpio[i]], b = INVERSO[limpio[i + 1]];
        const c = i + 2 < limpio.length ? INVERSO[limpio[i + 2]] : 0;
        const d = i + 3 < limpio.length ? INVERSO[limpio[i + 3]] : 0;
        const n = (a << 18) | (b << 12) | (c << 6) | d;
        salida[j++] = (n >> 16) & 255;
        if (i + 2 < limpio.length) salida[j++] = (n >> 8) & 255;
        if (i + 3 < limpio.length) salida[j++] = n & 255;
    }
    return salida.subarray(0, j);
}

export const u16 = (b: Uint8Array, o: number): number => b[o] | (b[o + 1] << 8);
export const u32 = (b: Uint8Array, o: number): number => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;
export const i32 = (b: Uint8Array, o: number): number => b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24);
export const u32be = (b: Uint8Array, o: number): number => ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0;
export const ascii = (b: Uint8Array, o: number, n: number): string => String.fromCharCode(...b.subarray(o, o + n));

let TABLA_CRC: Uint32Array | null = null;
function tablaCrc(): Uint32Array {
    if (TABLA_CRC) return TABLA_CRC;
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
        let c = n;
        for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
        t[n] = c >>> 0;
    }
    TABLA_CRC = t;
    return t;
}

export function crc32(b: Uint8Array, inicio = 0, fin = b.length): number {
    const t = tablaCrc();
    let c = 0xffffffff;
    for (let i = inicio; i < fin; i++) c = t[(c ^ b[i]) & 255] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
}

function adler32(b: Uint8Array): number {
    let a = 1, s = 0;
    for (let i = 0; i < b.length; i++) {
        a = (a + b[i]) % 65521;
        s = (s + a) % 65521;
    }
    return ((s << 16) | a) >>> 0;
}

function trozo(tipo: string, datos: Uint8Array): Uint8Array {
    const out = new Uint8Array(12 + datos.length);
    const v = new DataView(out.buffer);
    v.setUint32(0, datos.length);
    for (let i = 0; i < 4; i++) out[4 + i] = tipo.charCodeAt(i);
    out.set(datos, 8);
    v.setUint32(8 + datos.length, crc32(out, 4, 8 + datos.length));
    return out;
}

export const FIRMA_PNG = [137, 80, 78, 71, 13, 10, 26, 10] as const;

/** Codifica píxeles RGBA (fila a fila, de arriba abajo) como PNG. */
export function codificarPng(ancho: number, alto: number, rgba: Uint8Array): Uint8Array {
    const fila = ancho * 4;
    const crudo = new Uint8Array((fila + 1) * alto);
    for (let y = 0; y < alto; y++) {
        crudo[y * (fila + 1)] = 0; // filtro «ninguno»
        crudo.set(rgba.subarray(y * fila, (y + 1) * fila), y * (fila + 1) + 1);
    }
    const bloques = Math.max(1, Math.ceil(crudo.length / 65535));
    const zlib = new Uint8Array(2 + crudo.length + bloques * 5 + 4);
    zlib[0] = 0x78; zlib[1] = 0x01;
    let o = 2;
    for (let i = 0; i < bloques; i++) {
        const desde = i * 65535;
        const n = Math.min(65535, crudo.length - desde);
        zlib[o++] = i === bloques - 1 ? 1 : 0;
        zlib[o++] = n & 255; zlib[o++] = n >> 8;
        zlib[o++] = ~n & 255; zlib[o++] = (~n >> 8) & 255;
        zlib.set(crudo.subarray(desde, desde + n), o);
        o += n;
    }
    new DataView(zlib.buffer).setUint32(o, adler32(crudo));
    const ihdr = new Uint8Array(13);
    const v = new DataView(ihdr.buffer);
    v.setUint32(0, ancho); v.setUint32(4, alto);
    ihdr[8] = 8; ihdr[9] = 6; // 8 bits, RGBA
    const partes = [Uint8Array.from(FIRMA_PNG), trozo("IHDR", ihdr), trozo("IDAT", zlib), trozo("IEND", new Uint8Array(0))];
    const total = new Uint8Array(partes.reduce((t, p) => t + p.length, 0));
    let k = 0;
    for (const p of partes) { total.set(p, k); k += p.length; }
    return total;
}
