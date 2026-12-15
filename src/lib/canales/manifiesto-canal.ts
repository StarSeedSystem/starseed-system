import type { MemoryRootBranch } from "../memorias/memory-root";
import { nombreProhibido } from "./espacio-canal";
import { sha256Texto, TOPE_BYTES_EDITAR } from "./propuesta-cambio";

function normalizarRuta(ruta: string): string {
    return ruta.replace(/\\/g, "/").split("/").filter((segmento) => segmento !== "" && segmento !== ".").join("/");
}

function motivoOmision(ruta: string, contenido: string): string | null {
    const segmentos = ruta.split("/");
    if (!ruta) return "La ruta está vacía.";
    if (ruta.includes("\0")) return "La ruta contiene caracteres no válidos.";
    if (segmentos.some((segmento) => segmento === "..")) return "La ruta contiene «..».";
    if (segmentos.some(nombreProhibido)) return "La ruta contiene un nombre prohibido.";
    if (new TextEncoder().encode(contenido).length > TOPE_BYTES_EDITAR) return "El contenido pasa de 200 KB.";
    if (contenido.includes("\0")) return "El contenido parece binario.";
    return null;
}

function compararTexto(a: string, b: string): number {
    return a < b ? -1 : a > b ? 1 : 0;
}

export function manifiestoDeCanal(
    canal: string,
    archivos: { ruta: string; contenido: string }[],
): { canal: string; ramas: MemoryRootBranch[]; omitidos: { ruta: string; motivo: string }[] } {
    const ramas: MemoryRootBranch[] = [];
    const omitidos: { ruta: string; motivo: string }[] = [];
    const ultimos = new Map<string, { ruta: string; contenido: string }>();

    for (const archivo of archivos) {
        const ruta = normalizarRuta(archivo.ruta);
        ultimos.set(ruta, { ruta, contenido: archivo.contenido });
    }

    for (const archivo of ultimos.values()) {
        const motivo = motivoOmision(archivo.ruta, archivo.contenido);
        if (motivo) {
            omitidos.push({ ruta: archivo.ruta, motivo });
            continue;
        }
        // «memory» es el tipo existente más cercano: un archivo de canal es una memoria del root, no un tipo nuevo.
        const rama: MemoryRootBranch = {
            rama: archivo.ruta,
            tipo: "memory",
            archivo: archivo.ruta,
            scope: "canal",
            hash: sha256Texto(archivo.contenido),
        };
        ramas.push(rama);
    }

    ramas.sort((a, b) => compararTexto(a.archivo, b.archivo));
    omitidos.sort((a, b) => compararTexto(a.ruta, b.ruta));
    return { canal, ramas, omitidos };
}
