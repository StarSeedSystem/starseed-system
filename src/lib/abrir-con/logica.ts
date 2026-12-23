// ════════════════════════════════════════════════════════════════════════════
// «Abrir con StarSeed OS» · decisiones puras (ABR1223, 2026-12-23)
// Qué visor toca, qué tipo real tiene un archivo sin extensión fiable y qué se dice cuando no se puede ver.
// Sin red, sin DOM y sin node:*. Contrato: architecture/abrir-con-starseed-os-1223.md
// ════════════════════════════════════════════════════════════════════════════

import { detectKind, extOf, type ContentKind } from "@/components/dashboard/apps/content/content-types";

export const RUTA_ABRIR_CON = "/abrir-con";
/** A partir de aquí no se carga en memoria: se dice, en vez de dejar la ventana congelada. */
export const MAX_VER_BYTES = 1024 * 1024 * 1024;
/** El texto se pinta entero en la página: por encima se enseña solo el principio. */
export const MAX_TEXTO_BYTES = 2 * 1024 * 1024;
/** Lo que se mira de un archivo para saber qué es. */
export const BYTES_MUESTRA = 4096;

const MIME: Record<string, string> = {
    png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", avif: "image/avif",
    bmp: "image/bmp", svg: "image/svg+xml", ico: "image/x-icon",
    mp4: "video/mp4", m4v: "video/mp4", webm: "video/webm", mov: "video/quicktime", mkv: "video/x-matroska", ogv: "video/ogg",
    mp3: "audio/mpeg", wav: "audio/wav", ogg: "audio/ogg", flac: "audio/flac", m4a: "audio/mp4", aac: "audio/aac", opus: "audio/ogg",
    pdf: "application/pdf", html: "text/html", htm: "text/html", md: "text/markdown", markdown: "text/markdown", txt: "text/plain",
    csv: "text/csv", tsv: "text/tab-separated-values", json: "application/json", xml: "application/xml",
    glb: "model/gltf-binary", gltf: "model/gltf+json", zip: "application/zip",
    docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    odt: "application/vnd.oasis.opendocument.text", ods: "application/vnd.oasis.opendocument.spreadsheet",
    odp: "application/vnd.oasis.opendocument.presentation", epub: "application/epub+zip",
};

export function mimeDe(nombre: string): string {
    return MIME[extOf(nombre)] ?? "";
}

/** El tipo por los primeros bytes: vale cuando el nombre no dice nada («descarga», «archivo (1)»). */
export function mimeDeFirma(b: Uint8Array): string {
    const ascii = (desde: number, n: number) => String.fromCharCode(...b.subarray(desde, desde + n));
    if (b[0] === 0x89 && ascii(1, 3) === "PNG") return "image/png";
    if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
    if (ascii(0, 4) === "GIF8") return "image/gif";
    if (ascii(0, 4) === "RIFF" && ascii(8, 4) === "WEBP") return "image/webp";
    if (ascii(0, 4) === "RIFF" && ascii(8, 4) === "WAVE") return "audio/wav";
    if (ascii(0, 5) === "%PDF-") return "application/pdf";
    if (ascii(4, 4) === "ftyp") {
        const marca = ascii(8, 4);
        if (marca === "avif") return "image/avif";
        if (marca === "heic" || marca === "heix" || marca === "mif1") return "image/heic";
        if (marca.startsWith("M4A")) return "audio/mp4";
        return marca.startsWith("qt") ? "video/quicktime" : "video/mp4";
    }
    if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return "video/webm";
    if (ascii(0, 4) === "OggS") return "audio/ogg";
    if (ascii(0, 4) === "fLaC") return "audio/flac";
    if (ascii(0, 3) === "ID3") return "audio/mpeg";
    if (ascii(0, 4) === "glTF") return "model/gltf-binary";
    if (ascii(0, 4) === "PK\u0003\u0004") return "application/zip";
    return "";
}

/** ¿Se puede leer como texto? Sin bytes nulos, UTF-8 válido y casi sin caracteres de control. */
export function pareceTexto(b: Uint8Array, completo = false): boolean {
    if (b.length === 0) return completo;
    let raros = 0;
    for (const x of b) {
        if (x === 0) return false;
        if (x < 0x09 || (x > 0x0d && x < 0x20 && x !== 0x1b)) raros += 1;
    }
    if (raros / b.length > 0.01) return false;
    try {
        // `stream` cuando es solo el principio: la muestra puede cortar una letra por la mitad.
        new TextDecoder("utf-8", { fatal: true }).decode(b, { stream: !completo });
        return true;
    } catch {
        return false;
    }
}

export type Vista =
    | { tipo: "visor"; kind: ContentKind; mime: string }
    | { tipo: "pagina-aislada"; mime: string }
    | { tipo: "sin-visor"; motivo: string; mime: string };

/** Formatos de imagen que un navegador normal no pinta aunque sean «imagen»: van al conversor. */
const IMAGEN_SIN_VISOR = new Set(["image/heic", "image/heif", "image/tiff", "image/vnd.adobe.photoshop", "image/x-photoshop", "image/jxl", "image/jp2"]);

/**
 * Qué enseñar. El nombre manda si su extensión se conoce; si no, los primeros bytes; si no, el tipo que dijo el
 * sistema; y si aun así no se sabe pero es texto, se enseña como texto.
 */
export function decidirVista(a: { nombre: string; mime?: string; bytes: number; muestra: Uint8Array }): Vista {
    const mime = mimeDe(a.nombre) || mimeDeFirma(a.muestra) || (a.mime || "").toLowerCase().split(";")[0].trim();
    if (a.bytes > MAX_VER_BYTES) {
        return { tipo: "sin-visor", mime, motivo: "Es demasiado grande para verlo aquí. Puedes enviarlo a otra neurona sin abrirlo." };
    }
    if (IMAGEN_SIN_VISOR.has(mime)) return { tipo: "sin-visor", mime, motivo: "Esta imagen necesita convertirse antes de verla." };
    const texto = pareceTexto(a.muestra, a.bytes <= a.muestra.length);
    // Por el nombre primero: con el tipo, un .json o un .csv caerían en «dataset», que no tiene visor.
    let kind = detectKind({ name: a.nombre });
    if (kind === "unknown") kind = detectKind({ mime });
    if (kind === "dataset") kind = texto ? "text" : "unknown";
    // Una página que llega de fuera no se ejecuta nunca con los permisos de StarSeed OS.
    if (kind === "html") return { tipo: "pagina-aislada", mime: "text/html" };
    if (kind === "unknown" && texto) kind = "text";
    if ((kind === "text" || kind === "code" || kind === "markdown") && !texto) kind = "unknown";
    if (kind === "unknown") {
        return { tipo: "sin-visor", mime, motivo: "StarSeed OS todavía no tiene visor para este formato. Prueba una de las otras formas de abrirlo." };
    }
    return { tipo: "visor", kind, mime };
}

export function plataformaDe(ua: string): "windows" | "macos" | "linux" | "android" | "ios" {
    if (/android/i.test(ua)) return "android";
    if (/iphone|ipad|ipod/i.test(ua)) return "ios";
    if (/windows/i.test(ua)) return "windows";
    if (/mac os x|macintosh/i.test(ua)) return "macos";
    return "linux";
}

/** Dónde está la opción en cada sistema, con las palabras que la persona ve en su pantalla. */
export function dondeAparece(plataforma: string): string {
    switch (plataforma) {
        case "windows": return "Botón derecho sobre un archivo › «Abrir con StarSeed OS». En Windows 11 está dentro de «Mostrar más opciones».";
        case "macos": return "Botón derecho sobre un archivo en el Finder › «Abrir con» › StarSeed OS.";
        case "linux": return "Botón derecho sobre un archivo › «Abrir con» › StarSeed OS. En Dolphin y Nemo sale directamente en el menú; en Archivos de GNOME, también en «Scripts».";
        case "android": return "Mantén pulsado un archivo › «Compartir» o «Abrir con» › Abrir con StarSeed OS.";
        case "ios": return "En Archivos o Fotos, botón «Compartir» › StarSeed OS. iPhone y iPad no dejan añadir nada al menú de otras apps.";
        default: return "";
    }
}
