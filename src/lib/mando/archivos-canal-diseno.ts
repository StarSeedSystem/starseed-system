import type { AdjuntoRicoCanal } from "@/lib/mando/mensajes-ricos-canal";

export type FormatoSoportado =
    | "SVG"
    | "PNG"
    | "MP4"
    | "WAV"
    | "OTIO"
    | "BLEND"
    | "CUBE";

export type AdjuntoNormalizado = AdjuntoRicoCanal & {
    formatoNormalizado: FormatoSoportado;
    tieneCopiaDrive: boolean;
};

export type AdjuntosPorFormato = Record<FormatoSoportado, AdjuntoNormalizado[]>;

export const FORMATOS_SOPORTADOS: FormatoSoportado[] = [
    "SVG",
    "PNG",
    "MP4",
    "WAV",
    "OTIO",
    "BLEND",
    "CUBE",
];

export function normalizarAdjuntosDiseno(
    adjuntos: AdjuntoRicoCanal[]
): AdjuntoNormalizado[] {
    return adjuntos
        .map((adjunto) => {
            const formatoNormalizado = normalizarFormato(adjunto.formato);
            if (!formatoNormalizado) return null;
            return {
                ...adjunto,
                formatoNormalizado,
                tieneCopiaDrive: Boolean(adjunto.url_drive),
            };
        })
        .filter((adjunto): adjunto is AdjuntoNormalizado => adjunto !== null);
}

export function agruparAdjuntosPorFormato(
    adjuntos: AdjuntoNormalizado[]
): AdjuntosPorFormato {
    const grupos: Partial<AdjuntosPorFormato> = {};

    for (const adjunto of adjuntos) {
        const formato = adjunto.formatoNormalizado;
        if (!grupos[formato]) {
            grupos[formato] = [];
        }
        grupos[formato]!.push(adjunto);
    }

    const resultado: AdjuntosPorFormato = {
        SVG: [],
        PNG: [],
        MP4: [],
        WAV: [],
        OTIO: [],
        BLEND: [],
        CUBE: [],
    };

    for (const formato of FORMATOS_SOPORTADOS) {
        resultado[formato] = grupos[formato] ?? [];
    }

    return resultado;
}

function normalizarFormato(formato: string): FormatoSoportado | null {
    const upper = formato.toUpperCase();

    if (upper === "SVG") return "SVG";
    if (upper === "PNG") return "PNG";
    if (upper === "MP4") return "MP4";
    if (upper === "WAV") return "WAV";
    if (upper === "OTIO") return "OTIO";
    if (upper === "BLEND") return "BLEND";
    if (upper === "CUBE") return "CUBE";

    return null;
}