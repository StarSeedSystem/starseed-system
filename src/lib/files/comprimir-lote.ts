/*
 * comprimir-lote — compresión de varias imágenes en el aparato (idea de pic-smaller).
 * Usa `comprimirImagen` (canvas del navegador): no descarga, no sube y no añade dependencias.
 */
import { comprimirImagen, type ComprimirImagenOpts } from "@/lib/files/comprimir-imagen";

const SIMULTANEAS = 2;
const MB = 1024 * 1024;

export interface ResultadoLote {
    original: File;
    /** El comprimido, o el original si no se ganaba nada. */
    resultado: File;
    ahorroBytes: number;
    ahorroPct: number;
}

export interface AvanceLote {
    hechas: number;
    total: number;
    ultima: ResultadoLote;
}

export interface ComprimirLoteOpts extends Pick<ComprimirImagenOpts, "formato" | "calidad" | "maxLado"> {
    onAvance?: (avance: AvanceLote) => void;
}

export async function comprimirLote(
    archivos: File[],
    opts: ComprimirLoteOpts = {},
    comprimir: typeof comprimirImagen = comprimirImagen,
): Promise<ResultadoLote[]> {
    const { onAvance, formato, calidad, maxLado = Infinity } = opts;
    const salida = new Array<ResultadoLote>(archivos.length);
    let siguiente = 0;
    let hechas = 0;

    const trabajar = async (): Promise<void> => {
        while (siguiente < archivos.length) {
            const i = siguiente++;
            const original = archivos[i];
            let resultado = original;
            try {
                // maxBytes 0: en un lote pedido a mano se intenta con todas, pesen lo que pesen.
                const nuevo = await comprimir(original, { formato, calidad, maxLado, maxBytes: 0 });
                if (nuevo.size < original.size) resultado = nuevo;
            } catch {
                // Un fallo no detiene el lote: esa imagen se queda como estaba.
            }
            const ahorroBytes = original.size - resultado.size;
            const ahorroPct = original.size ? Math.round((ahorroBytes / original.size) * 100) : 0;
            salida[i] = { original, resultado, ahorroBytes, ahorroPct };
            onAvance?.({ hechas: ++hechas, total: archivos.length, ultima: salida[i] });
        }
    };

    await Promise.all(Array.from({ length: Math.min(SIMULTANEAS, archivos.length) }, trabajar));
    return salida;
}

/**
 * Texto para enseñar ANTES de comprimir: cuánto ocupa el lote y si cabe en este aparato.
 * El tope por imagen (10 MB por cada GB de memoria) es una estimación prudente.
 */
export function describirLote(archivos: File[], memoriaGb = 4): { bytes: number; cabe: boolean; texto: string } {
    const bytes = archivos.reduce((suma, f) => suma + f.size, 0);
    const tope = memoriaGb * 10 * MB;
    const grande = archivos.find((f) => f.size > tope);
    const enMb = (n: number) => `${(n / MB).toFixed(1)} MB`;
    const cuantas = `${archivos.length} ${archivos.length === 1 ? "imagen" : "imágenes"}, ${enMb(bytes)}.`;
    const texto = grande
        ? `${cuantas} «${grande.name}» pesa ${enMb(grande.size)} y este aparato admite unos ${enMb(tope)} por imagen. Quítala o comprímela desde otro aparato con más memoria o desde un servidor propio de tu red.`
        : `${cuantas} Se comprimen en este aparato. No se sube ni se descarga nada.`;
    return { bytes, cabe: !grande, texto };
}
