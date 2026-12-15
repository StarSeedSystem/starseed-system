import type { MemoryRootBranch } from "../memorias/memory-root";
import { nombreProhibido } from "./espacio-canal";
import { sha256Texto } from "./propuesta-cambio";

// Los archivos de un canal son memoria operativa; «memory» es el tipo existente más cercano.
const TIPO_ARCHIVO_CANAL = "memory";
const SCOPE_CANAL = "canal";
const TOPE_BYTES_ARCHIVO = 200 * 1024;

function normalizarRuta(ruta: string): string {
    return ruta.replace(/\\/g, "/").split("/").filter((segmento) => segmento !== "" && segmento !== ".").join("/");
}

function contieneNombreProhibido(ruta: string): boolean {
    return ruta.split("/").some((segmento) => nombreProhibido(segmento));
}

export function manifiestoDeCanal(
    canal: string,
    archivos: { ruta: string; contenido: string }[],
): {
    canal: string;
    ramas: MemoryRootBranch[];
    omitidos: { ruta: string; motivo: string }[];
} {
    const ramas: MemoryRootBranch[] = [];
    const omitidos: { ruta: string; motivo: string }[] = [];
    const ultimosPorRuta = new Map<string, { ruta: string; contenido: string }>();

    for (const archivo of archivos) {
        const ruta = normalizarRuta(archivo.ruta);
        ultimosPorRuta.set(ruta, { ruta: archivo.ruta, contenido: archivo.contenido });
    }

    const entradas = Array.from(ultimosPorRuta.entries()).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    for (const [ruta, archivo] of entradas) {
        if (!ruta) {
            omitidos.push({ ruta: archivo.ruta, motivo: "La ruta está vacía." });
            continue;
        }
        if (contieneNombreProhibido(ruta)) {
            omitidos.push({ ruta: archivo.ruta, motivo: "El nombre de la ruta está prohibido." });
            continue;
        }
        if (ruta.split("/").includes("..")) {
            omitidos.push({ ruta: archivo.ruta, motivo: "La ruta contiene «..»." });
            continue;
        }
        if (archivo.contenido.includes("\0")) {
            omitidos.push({ ruta: archivo.ruta, motivo: "El contenido parece binario." });
            continue;
        }
        if (new TextEncoder().encode(archivo.contenido).length > TOPE_BYTES_ARCHIVO) {
            omitidos.push({ ruta: archivo.ruta, motivo: "El contenido pasa de 200 KB." });
            continue;
        }
        ramas.push({
            rama: ruta,
            tipo: TIPO_ARCHIVO_CANAL,
            archivo: ruta,
            scope: SCOPE_CANAL,
            hash: sha256Texto(archivo.contenido),
        });
    }

    return { canal, ramas, omitidos };
}
