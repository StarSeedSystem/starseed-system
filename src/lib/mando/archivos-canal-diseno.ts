export type FormatoDiseno =
    | "vector-svg"
    | "imagen"
    | "video"
    | "audio"
    | "timeline"
    | "blender-3d"
    | "lut"
    | "hyperframes-html"
    | "json"
    | "markdown"
    | "csv"
    | "archivo";

export type AdjuntoCanalDiseno = {
    nombre: string;
    formato: FormatoDiseno;
    tamano: number;
    ruta_capa: string;
    url_biblioteca: string;
    url_visor: string;
    url_drive?: string;
};

export type AdjuntoRicoEntrada = {
    nombre: string;
    formato: string;
    tamano?: number;
    ruta_capa?: string;
    url_biblioteca?: string;
    url_visor?: string;
    url_drive?: string;
    extracto?: string;
};

export type AdjuntoNormalizado = AdjuntoCanalDiseno & {
    formatoNormalizado: FormatoDiseno;
    tieneCopiaDrive: boolean;
    extracto?: string;
};

export type AdjuntosPorFormato = Record<FormatoDiseno, AdjuntoNormalizado[]>;

export const FORMATOS_DISENO: FormatoDiseno[] = [
    "vector-svg", "imagen", "video", "audio", "timeline",
    "blender-3d", "lut", "hyperframes-html", "json", "markdown", "csv", "archivo",
];

const FORMATO_MAP: Record<string, FormatoDiseno> = {
    svg: "vector-svg", png: "imagen", jpg: "imagen", jpeg: "imagen", gif: "imagen", webp: "imagen",
    mp4: "video", mov: "video", avi: "video", webm: "video",
    mp3: "audio", wav: "audio", ogg: "audio", flac: "audio",
    otio: "timeline", blend: "blender-3d", cube: "lut", html: "hyperframes-html",
    json: "json", md: "markdown", csv: "csv",
};

function mapearFormato(f: string): FormatoDiseno {
    const l = f.toLowerCase();
    return FORMATOS_DISENO.includes(l as FormatoDiseno) ? l as FormatoDiseno : FORMATO_MAP[l] ?? "archivo";
}

export function normalizarAdjuntosDiseno(raw: AdjuntoRicoEntrada[]): AdjuntoNormalizado[] {
    return raw.map((a) => {
        const fn = mapearFormato(a.formato);
        const rc = a.ruta_capa ?? `produccion-starseed/${a.nombre}`;
        return {
            nombre: a.nombre, formato: fn, tamano: a.tamano ?? 0, ruta_capa: rc,
            url_biblioteca: `/library?tab=personal&capa=produccion-starseed&ruta=${encodeURIComponent(rc)}`,
            url_visor: a.url_visor ?? `/visor/${a.nombre}`, url_drive: a.url_drive,
            formatoNormalizado: fn, tieneCopiaDrive: Boolean(a.url_drive), extracto: a.extracto,
        };
    });
}

export function agruparAdjuntosPorFormato(lista: AdjuntoNormalizado[]): AdjuntosPorFormato {
    const g: Partial<AdjuntosPorFormato> = {};
    for (const a of lista) (g[a.formato] ??= []).push(a);
    return Object.fromEntries(FORMATOS_DISENO.map(f => [f, g[f] ?? []])) as AdjuntosPorFormato;
}

export function etiquetaFormatoDiseno(formato: string): string {
    const e: Record<string, string> = {
        "vector-svg": "Vector SVG", imagen: "Imagen", video: "Vídeo", audio: "Audio",
        timeline: "Línea de tiempo", "blender-3d": "Blender 3D", lut: "LUT",
        "hyperframes-html": "HyperFrames HTML", json: "JSON", markdown: "Markdown",
        csv: "CSV", archivo: "Archivo",
    };
    return e[formato] ?? formato;
}