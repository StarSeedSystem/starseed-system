// archivos-canal-diseno · PAZ1202B · adjuntos multiformato del canal de diseño.
// Puro: sin Node ni React; enlace principal a Biblioteca y Drive como respaldo.
export type FormatoDiseno = "vector-svg" | "imagen" | "video" | "audio" | "timeline" | "blender-3d" | "lut" | "hyperframes-html" | "json" | "markdown" | "csv" | "archivo";

export type AdjuntoCanalDiseno = {
    nombre: string;
    formato: FormatoDiseno;
    tamano?: number;
    ruta_capa?: string;
    url_biblioteca?: string;
    url_visor?: string;
    url_drive?: string;
};

const CAPA = "produccion-starseed";
const BASE_BIBLIOTECA = `/library?tab=personal&capa=${CAPA}&ruta=`;

const ETIQUETAS: Record<FormatoDiseno, string> = {
    "vector-svg": "Vector SVG", imagen: "Imagen", video: "Vídeo", audio: "Audio",
    timeline: "Línea de tiempo", "blender-3d": "Blender 3D", lut: "LUT de color",
    "hyperframes-html": "HTML HyperFrames", json: "JSON", markdown: "Markdown",
    csv: "CSV", archivo: "Archivo",
};

const MAPA_FORMATOS: Record<string, FormatoDiseno> = {
    svg: "vector-svg", vector: "vector-svg",
    image: "imagen", img: "imagen", jpg: "imagen", jpeg: "imagen", png: "imagen",
    webp: "imagen", gif: "imagen", avif: "imagen", bmp: "imagen", tif: "imagen",
    tiff: "imagen", heic: "imagen",
    mp4: "video", mov: "video", webm: "video", mkv: "video", avi: "video",
    mp3: "audio", wav: "audio", ogg: "audio", flac: "audio", m4a: "audio", aac: "audio",
    blend: "blender-3d", blender: "blender-3d", blender3d: "blender-3d",
    obj: "blender-3d", fbx: "blender-3d", glb: "blender-3d", gltf: "blender-3d",
    stl: "blender-3d", usdz: "blender-3d", "3d": "blender-3d",
    cube: "lut", "3dl": "lut", color: "lut",
    html: "hyperframes-html", htm: "hyperframes-html", hyperframes: "hyperframes-html",
    md: "markdown", tsv: "csv", tabla: "csv", file: "archivo",
};

function texto(valor: unknown): string | undefined {
    return typeof valor === "string" && valor.trim() ? valor.trim() : undefined;
}

function rutaLimpia(valor: unknown): string | undefined {
    if (typeof valor !== "string") return undefined;
    const crudo = valor.trim().replace(/\\/g, "/");
    if (!crudo || crudo.startsWith("/") || crudo.startsWith("~") || /^[a-zA-Z]:\//.test(crudo)) {
        return undefined;
    }
    const partes = crudo.split("/").filter((p) => p && p !== ".");
    if (partes.some((p) => p === "..")) return undefined;
    if (partes[0] === CAPA) partes.shift();
    return partes.length ? partes.join("/") : undefined;
}

function normalizarFormato(valor: unknown, nombre: string): FormatoDiseno {
    const crudo = typeof valor === "string" ? valor.trim().toLowerCase() : "";
    if (crudo && Object.prototype.hasOwnProperty.call(ETIQUETAS, crudo)) {
        return crudo as FormatoDiseno;
    }
    const porAlias = MAPA_FORMATOS[crudo];
    if (porAlias) return porAlias;
    const extension = nombre.toLowerCase().split(".").pop() ?? "";
    if (extension && Object.prototype.hasOwnProperty.call(ETIQUETAS, extension)) {
        return extension as FormatoDiseno;
    }
    return MAPA_FORMATOS[extension] ?? "archivo";
}

export function normalizarAdjuntosDiseno(raw: unknown): AdjuntoCanalDiseno[] {
    if (!Array.isArray(raw)) return [];
    const salida: AdjuntoCanalDiseno[] = [];
    for (const item of raw) {
        if (!item || typeof item !== "object") continue;
        const a = item as Record<string, unknown>;
        const nombre = texto(a.nombre);
        if (!nombre) continue;
        const ruta = rutaLimpia(a.ruta_capa);
        const urlBiblioteca = ruta
            ? `${BASE_BIBLIOTECA}${encodeURIComponent(ruta).replace(/%2F/g, "/")}`
            : texto(a.url_biblioteca);
        const urlVisor = texto(a.url_visor);
        const urlDrive = texto(a.url_drive);
        salida.push({
            nombre,
            formato: normalizarFormato(a.formato, nombre),
            ...(typeof a.tamano === "number" && Number.isFinite(a.tamano) ? { tamano: a.tamano } : {}),
            ...(ruta ? { ruta_capa: ruta } : {}),
            ...(urlBiblioteca ? { url_biblioteca: urlBiblioteca } : {}),
            ...(urlVisor ? { url_visor: urlVisor } : {}),
            ...(urlDrive ? { url_drive: urlDrive } : {}),
        });
    }
    return salida;
}

export function agruparAdjuntosPorFormato(
    lista: AdjuntoCanalDiseno[],
): Partial<Record<FormatoDiseno, AdjuntoCanalDiseno[]>> {
    const grupos: Partial<Record<FormatoDiseno, AdjuntoCanalDiseno[]>> = {};
    for (const adjunto of lista) {
        (grupos[adjunto.formato] ??= []).push(adjunto);
    }
    return grupos;
}

export function etiquetaFormatoDiseno(formato: FormatoDiseno): string {
    return ETIQUETAS[formato];
}
