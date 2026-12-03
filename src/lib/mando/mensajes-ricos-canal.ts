/**
 * Mensajes ricos del canal de Genesis · tipos y utilidades puras (MCR1202A)
 * ─────────────────────────────────────────────────────────────────────────────
 * Módulo puro sin dependencias de Node/React. Define los contratos de los
 * adjuntos y enlaces que circulan por el chat del Director y las funciones
 * para extraerlos, clasificarlos y generar previews seguras.
 */

export interface ContextoEntregaCanal {
    proyecto: string;
    paso: string;
    parte: string;
    plan: string;
    estado: string;
    resumen: string;
    version: string;
}

export interface EstadoNodoSincronia {
    nodo: string;
    estado: string;
    detalle?: string;
}

export interface PermisosCapaCanal {
    capa: string;
    visibilidad: "publica" | "privada" | "compartida";
    acceso: "lectura" | "escritura" | "admin";
    propietario: string;
    ruta_raiz: string;
}

export interface RespuestaArchivoCanal {
    mensaje_id?: string;
    archivo?: string;
    version?: string;
    accion?: "crear" | "actualizar" | "eliminar" | "mover";
}

export interface AdjuntoRicoCanal {
    nombre: string;
    formato: string;
    categoria_media?: "imagen" | "video" | "audio" | "documento" | "codigo" | "otro";
    mime?: string;
    tamano?: number;
    ruta_capa?: string;
    url_biblioteca?: string;
    url_visor?: string;
    url_preview?: string;
    url_drive?: string;
    extracto?: string;
    herramientas_abiertas?: string[];
    version?: string;
    versiones?: string[];
}

export interface EnlaceDetectadoCanal {
    url: string;
    tipo: "externo" | "interno";
    dominio?: string;
}

const URL_REGEX = /https?:\/\/[^\s<>"{}|\\^`\[\]]+/g;
const RUTA_INTERNA_REGEX = /(?:\/library|\/biblioteca\/visor)[^\s<>"{}|\\^`\[\]]*/g;

export function extraerEnlacesMensaje(texto: string): EnlaceDetectadoCanal[] {
    if (!texto || typeof texto !== "string") return [];

    const enlaces: EnlaceDetectadoCanal[] = [];
    const urlsExternas = texto.match(URL_REGEX) ?? [];
    const rutasInternas = texto.match(RUTA_INTERNA_REGEX) ?? [];

    for (const url of urlsExternas) {
        try {
            const u = new URL(url);
            enlaces.push({
                url,
                tipo: "externo",
                dominio: u.hostname,
            });
        } catch {
            enlaces.push({ url, tipo: "externo" });
        }
    }

    for (const ruta of rutasInternas) {
        enlaces.push({ url: ruta, tipo: "interno" });
    }

    return enlaces;
}

const CATEGORIAS_POR_EXTENSION: Record<string, AdjuntoRicoCanal["categoria_media"]> = {
    // Imagen
    jpg: "imagen",
    jpeg: "imagen",
    png: "imagen",
    gif: "imagen",
    webp: "imagen",
    svg: "imagen",
    bmp: "imagen",
    tiff: "imagen",
    avif: "imagen",
    heic: "imagen",
    // Video
    mp4: "video",
    webm: "video",
    mov: "video",
    avi: "video",
    mkv: "video",
    m4v: "video",
    // Audio
    mp3: "audio",
    wav: "audio",
    ogg: "audio",
    flac: "audio",
    m4a: "audio",
    aac: "audio",
    // Documento
    pdf: "documento",
    doc: "documento",
    docx: "documento",
    txt: "documento",
    md: "documento",
    rtf: "documento",
    odt: "documento",
    // Código
    ts: "codigo",
    tsx: "codigo",
    js: "codigo",
    jsx: "codigo",
    json: "codigo",
    py: "codigo",
    rs: "codigo",
    go: "codigo",
    java: "codigo",
    cpp: "codigo",
    c: "codigo",
    h: "codigo",
    css: "codigo",
    html: "codigo",
    sql: "codigo",
    sh: "codigo",
    yaml: "codigo",
    yml: "codigo",
    toml: "codigo",
};

export function clasificarCategoriaMedia(
    nombre: string,
    formato: string
): AdjuntoRicoCanal["categoria_media"] {
    const ext = nombre.toLowerCase().split(".").pop() ?? "";
    const fmt = formato.toLowerCase();

    if (CATEGORIAS_POR_EXTENSION[ext]) return CATEGORIAS_POR_EXTENSION[ext];
    if (CATEGORIAS_POR_EXTENSION[fmt]) return CATEGORIAS_POR_EXTENSION[fmt];

    if (fmt.startsWith("image/")) return "imagen";
    if (fmt.startsWith("video/")) return "video";
    if (fmt.startsWith("audio/")) return "audio";
    if (
        fmt.includes("javascript") ||
        fmt.includes("typescript") ||
        fmt.includes("json") ||
        fmt.includes("source")
    ) return "codigo";
    if (
        fmt.includes("pdf") ||
        fmt.includes("document") ||
        fmt.includes("text/")
    ) return "documento";

    return "otro";
}

export function urlPreviewSeguroArchivo(adjunto: AdjuntoRicoCanal): string | null {
    if (!adjunto) return null;

    if (adjunto.url_preview) return adjunto.url_preview;
    if (adjunto.url_visor) return adjunto.url_visor;
    if (adjunto.url_biblioteca) return adjunto.url_biblioteca;
    if (adjunto.url_drive) return adjunto.url_drive;

    return null;
}
