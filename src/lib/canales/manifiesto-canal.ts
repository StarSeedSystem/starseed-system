import { MemoryRootBranch } from "@/lib/memorias/memory-root";
import { BRANCH_TIPOS, type BranchTipo } from "@/lib/memory-sync/manifest";
import { sha256Texto } from "./propuesta-cambio";
import { nombreProhibido } from "./espacio-canal";

const TOPE_BYTES = 200 * 1024;

function normalizarRuta(ruta: string): string {
    const segmentos = ruta.split("/").filter((s) => s !== "" && s !== ".");
    return segmentos.join("/");
}

function tienePuntoPunto(ruta: string): boolean {
    return ruta.split("/").some((s) => s === "..");
}

function esBinario(contenido: string): boolean {
    return contenido.includes("\u0000");
}

function obtenerTipoParaCanal(): BranchTipo {
    return "memory";
}

export function manifiestoDeCanal(
    canal: string,
    archivos: { ruta: string; contenido: string }[]
): { canal: string; ramas: MemoryRootBranch[]; omitidos: { ruta: string; motivo: string }[] } {
    const vistos = new Map<string, { ruta: string; contenido: string }>();

    for (const archivo of archivos) {
        const rutaNormalizada = normalizarRuta(archivo.ruta);
        if (rutaNormalizada === "") continue;
        vistos.set(rutaNormalizada, { ruta: rutaNormalizada, contenido: archivo.contenido });
    }

    const ramas: MemoryRootBranch[] = [];
    const omitidos: { ruta: string; motivo: string }[] = [];

    const rutasOrdenadas = Array.from(vistos.keys()).sort();

    for (const ruta of rutasOrdenadas) {
        const { contenido } = vistos.get(ruta)!;

        if (tienePuntoPunto(ruta)) {
            omitidos.push({ ruta, motivo: "ruta con «..»" });
            continue;
        }

        const segmentos = ruta.split("/");
        if (segmentos.some((s) => nombreProhibido(s))) {
            omitidos.push({ ruta, motivo: "nombre prohibido" });
            continue;
        }

        if (new TextEncoder().encode(contenido).length > TOPE_BYTES) {
            omitidos.push({ ruta, motivo: "contenido mayor a 200 KB" });
            continue;
        }

        if (esBinario(contenido)) {
            omitidos.push({ ruta, motivo: "archivo binario" });
            continue;
        }

        const hash = sha256Texto(contenido);
        const tipo = obtenerTipoParaCanal();

        ramas.push({
            rama: ruta,
            tipo,
            archivo: ruta,
            scope: "canal",
            hash,
            status: "ok",
        });
    }

    return { canal, ramas, omitidos };
}