import { MemoryRootBranch } from "@/lib/memorias/memory-root";
import { BranchTipo, BRANCH_TIPOS } from "@/lib/memory-sync/manifest";
import { sha256Texto } from "./propuesta-cambio";
import { nombreProhibido } from "./espacio-canal";

const TOPE_BYTES = 200 * 1024;

export function manifiestoDeCanal(
    canal: string,
    archivos: { ruta: string; contenido: string }[]
): { canal: string; ramas: MemoryRootBranch[]; omitidos: { ruta: string; motivo: string }[] } {
    const vistos = new Map<string, { ruta: string; contenido: string }>();
    const omitidos: { ruta: string; motivo: string }[] = [];

    for (const archivo of archivos) {
        const rutaOriginal = archivo.ruta;
        const contenido = archivo.contenido;

        if (rutaOriginal.includes("..")) {
            omitidos.push({ ruta: rutaOriginal, motivo: "ruta con «..»" });
            continue;
        }

        const segmentos = rutaOriginal.split("/").filter((s) => s !== "" && s !== ".");
        if (segmentos.some(nombreProhibido)) {
            omitidos.push({ ruta: rutaOriginal, motivo: "nombre prohibido" });
            continue;
        }

        if (new TextEncoder().encode(contenido).length > TOPE_BYTES) {
            omitidos.push({ ruta: rutaOriginal, motivo: "contenido mayor a 200 KB" });
            continue;
        }

        if (contenido.includes("\u0000")) {
            omitidos.push({ ruta: rutaOriginal, motivo: "contenido binario (NUL)" });
            continue;
        }

        const rutaNormalizada = segmentos.join("/");
        vistos.set(rutaNormalizada, { ruta: rutaNormalizada, contenido });
    }

    const rutasOrdenadas = Array.from(vistos.keys()).sort();
    const ramas: MemoryRootBranch[] = [];

    for (const rutaNormalizada of rutasOrdenadas) {
        const { contenido } = vistos.get(rutaNormalizada)!;
        const hash = sha256Texto(contenido);

        const tipo: BranchTipo = "memory";

        ramas.push({
            rama: rutaNormalizada,
            tipo,
            archivo: rutaNormalizada,
            scope: "canal",
            hash,
            status: "ok",
        });
    }

    return { canal, ramas, omitidos };
}
