export type FormatoAdjuntoCanalDiseno =
    | "vector-svg" | "imagen" | "video" | "audio" | "timeline"
    | "blender-3d" | "lut" | "hyperframes-html" | "json" | "markdown" | "csv" | "archivo";

export interface AdjuntoCanalDiseno {
    nombre: string;
    formato: FormatoAdjuntoCanalDiseno;
    tamano: number;
    ruta_capa?: string;
    url_biblioteca?: string;
    url_visor?: string;
    url_drive?: string;
}

interface RawAdjunto { nombre?: unknown; formato?: unknown; tamano?: unknown; ruta_capa?: unknown; url_drive?: unknown; }

const FORMATOS_VALIDOS = [
    "vector-svg", "imagen", "video", "audio", "timeline",
    "blender-3d", "lut", "hyperframes-html", "json", "markdown", "csv", "archivo",
] as const satisfies readonly FormatoAdjuntoCanalDiseno[];

function esFormatoValido(f: unknown): f is FormatoAdjuntoCanalDiseno {
    return typeof f === "string" && FORMATOS_VALIDOS.includes(f as FormatoAdjuntoCanalDiseno);
}

function construirUrlBiblioteca(rutaCapa: string, nombre: string): string {
    return `/library?tab=personal&capa=produccion-starseed&ruta=${encodeURIComponent(`${rutaCapa}/${nombre}`)}`;
}

export function normalizarAdjuntosDiseno(raw: unknown): AdjuntoCanalDiseno[] {
    if (!Array.isArray(raw)) return [];
    const resultado: AdjuntoCanalDiseno[] = [];
    for (const item of raw) {
        if (!item || typeof item !== "object") continue;
        const r = item as RawAdjunto;
        if (typeof r.nombre !== "string" || !r.nombre.trim()) continue;
        if (!esFormatoValido(r.formato)) continue;
        if (typeof r.tamano !== "number" || r.tamano < 0) continue;
        if (typeof r.ruta_capa !== "string" || !r.ruta_capa.trim()) continue;
        const adjunto: AdjuntoCanalDiseno = {
            nombre: r.nombre.trim(), formato: r.formato, tamano: r.tamano,
            ruta_capa: r.ruta_capa.trim(), url_biblioteca: construirUrlBiblioteca(r.ruta_capa.trim(), r.nombre.trim()),
        };
        if (typeof r.url_drive === "string" && r.url_drive.trim()) adjunto.url_drive = r.url_drive.trim();
        resultado.push(adjunto);
    }
    return resultado;
}

export function agruparAdjuntosPorFormato(lista: AdjuntoCanalDiseno[]): Map<FormatoAdjuntoCanalDiseno, AdjuntoCanalDiseno[]> {
    const grupos = new Map<FormatoAdjuntoCanalDiseno, AdjuntoCanalDiseno[]>();
    for (const a of lista) { const arr = grupos.get(a.formato) ?? []; arr.push(a); grupos.set(a.formato, arr); }
    return grupos;
}

export function etiquetaFormatoDiseno(formato: FormatoAdjuntoCanalDiseno): string {
    const etiquetas: Record<FormatoAdjuntoCanalDiseno, string> = {
        "vector-svg": "Vector SVG", imagen: "Imagen", video: "Vídeo", audio: "Audio",
        timeline: "Línea de tiempo", "blender-3d": "Blender 3D", lut: "LUT",
        "hyperframes-html": "HyperFrames HTML", json: "JSON", markdown: "Markdown", csv: "CSV", archivo: "Archivo",
    };
    return etiquetas[formato] ?? formato;
}