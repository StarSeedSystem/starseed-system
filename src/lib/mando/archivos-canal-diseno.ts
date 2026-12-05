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

export type AdjuntosPorFormato = Record<FormatoDiseno, AdjuntoCanalDiseno[]>;

export const FORMATOS_DISENO: FormatoDiseno[] = [
    "vector-svg",
    "imagen",
    "video",
    "audio",
    "timeline",
    "blender-3d",
    "lut",
    "hyperframes-html",
    "json",
    "markdown",
    "csv",
    "archivo",
];

export function normalizarAdjuntosDiseno(raw: AdjuntoCanalDiseno[]): AdjuntoCanalDiseno[] {
    return raw.map((adjunto) => {
        const urlBibliotecaCompleta = `/library?tab=personal&capa=produccion-starseed&ruta=${encodeURIComponent(
            adjunto.ruta_capa
        )}`;

        return {
            ...adjunto,
            url_biblioteca: urlBibliotecaCompleta,
        };
    });
}

export function agruparAdjuntosPorFormato(
    lista: AdjuntoCanalDiseno[]
): AdjuntosPorFormato {
    const grupos: Partial<AdjuntosPorFormato> = {};

    for (const adjunto of lista) {
        const formato = adjunto.formato;
        if (!grupos[formato]) {
            grupos[formato] = [];
        }
        grupos[formato]!.push(adjunto);
    }

    const resultado: AdjuntosPorFormato = {
        "vector-svg": [],
        imagen: [],
        video: [],
        audio: [],
        timeline: [],
        "blender-3d": [],
        lut: [],
        "hyperframes-html": [],
        json: [],
        markdown: [],
        csv: [],
        archivo: [],
    };

    for (const formato of FORMATOS_DISENO) {
        resultado[formato] = grupos[formato] ?? [];
    }

    return resultado;
}

export function etiquetaFormatoDiseno(formato: string): string {
    const etiquetas: Record<string, string> = {
        "vector-svg": "Vector SVG",
        imagen: "Imagen",
        video: "Vídeo",
        audio: "Audio",
        timeline: "Línea de tiempo",
        "blender-3d": "Blender 3D",
        lut: "LUT",
        "hyperframes-html": "HyperFrames HTML",
        json: "JSON",
        markdown: "Markdown",
        csv: "CSV",
        archivo: "Archivo",
    };

    return etiquetas[formato] ?? formato;
}