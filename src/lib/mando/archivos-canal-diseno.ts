export type FormatoAdjuntoCanalDiseno =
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
    formato: FormatoAdjuntoCanalDiseno;
    tamano: number;
    ruta_capa: string;
    url_biblioteca: string;
    url_visor: string;
    url_drive: string;
};

type RawAdjunto = {
    nombre: string;
    formato: string;
    tamano: number;
    ruta_capa: string;
    url_drive?: string;
};

const CAPAS_VALIDAS = ["produccion-starseed", "revision-taller"] as const;

function extraerCapaYRuta(ruta_capa: string): { capa: string; rutaRelativa: string } {
    const partes = ruta_capa.split("/");
    const capa = partes[0];
    const rutaRelativa = partes.slice(1).join("/");
    return { capa: CAPAS_VALIDAS.includes(capa as (typeof CAPAS_VALIDAS)[number]) ? capa : "produccion-starseed", rutaRelativa };
}

export function normalizarAdjuntosDiseno(raw: RawAdjunto[]): AdjuntoCanalDiseno[] {
    return raw.map((item) => {
        const { capa, rutaRelativa } = extraerCapaYRuta(item.ruta_capa);
        return {
            nombre: item.nombre,
            formato: item.formato as FormatoAdjuntoCanalDiseno,
            tamano: item.tamano,
            ruta_capa: item.ruta_capa,
            url_biblioteca: `/library?tab=personal&capa=${capa}&ruta=${rutaRelativa}`,
            url_visor: "",
            url_drive: item.url_drive ?? "",
        };
    });
}

export function agruparAdjuntosPorFormato(lista: AdjuntoCanalDiseno[]): Record<FormatoAdjuntoCanalDiseno, AdjuntoCanalDiseno[]> {
    const grupos: Partial<Record<FormatoAdjuntoCanalDiseno, AdjuntoCanalDiseno[]>> = {};

    for (const adjunto of lista) {
        if (!grupos[adjunto.formato]) {
            grupos[adjunto.formato] = [];
        }
        grupos[adjunto.formato]!.push(adjunto);
    }

    return grupos as Record<FormatoAdjuntoCanalDiseno, AdjuntoCanalDiseno[]>;
}

export function etiquetaFormatoDiseno(formato: string): string {
    const etiquetas: Record<FormatoAdjuntoCanalDiseno, string> = {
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

    return etiquetas[formato as FormatoAdjuntoCanalDiseno] ?? formato;
}
