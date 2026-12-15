import { MemoryRootBranch } from "@/lib/memorias/memory-root";
import { BRANCH_TIPOS, type BranchTipo } from "@/lib/memory-sync/manifest";
import { sha256Texto } from "./propuesta-cambio";
import { nombreProhibido } from "./espacio-canal";

const TOPE_BYTES = 200 * 1024;

function normalizarRuta(ruta: string): string {
    return ruta
        .split("/")
        .filter((s) => s !== "" && s !== ".")
        .join("/");
}

function esBinario(contenido: string): boolean {
    return contenido.includes("\u0000");
}

function elegirTipoParaCanal(): BranchTipo {
    // "memory" es el tipo más adecuado para archivos de canal porque:
    // - Los canales contienen memoria de trabajo, notas, configuraciones y estado
    // - No son "soul" (identidad), "skill" (habilidad), "dream" (aspiración), "task" (tarea puntual),
    //   "aurora" (evento), "style" (estética), "accounts" (cuentas) ni "log" (registro temporal)
    // - "memory" cubre contenido general persistente de un espacio de trabajo
    return "memory";
}

export function manifiestoDeCanal(
    canal: string,
    archivos: { ruta: string; contenido: string }[]
): { canal: string; ramas: MemoryRootBranch[]; omitidos: { ruta: string; motivo: string }[] } {
    const vistas = new Map<string, { ruta: string; contenido: string }>();

    for (const archivo of archivos) {
        const normalizada = normalizarRuta(archivo.ruta);
        if (normalizada) {
            vistas.set(normalizada, { ruta: normalizada, contenido: archivo.contenido });
        }
    }

    const ramas: MemoryRootBranch[] = [];
    const omitidos: { ruta: string; motivo: string }[] = [];
    const tipoCanal = elegirTipoParaCanal();

    for (const [rutaNorm, { contenido }] of vistas) {
        const segmentos = rutaNorm.split("/");
        const nombreArchivo = segmentos[segmentos.length - 1];

        if (nombreProhibido(nombreArchivo)) {
            omitidos.push({ ruta: rutaNorm, motivo: `nombre prohibido: ${nombreArchivo}` });
            continue;
        }

        if (rutaNorm.includes("..")) {
            omitidos.push({ ruta: rutaNorm, motivo: "ruta con «..»" });
            continue;
        }

        const bytes = new TextEncoder().encode(contenido).length;
        if (bytes > TOPE_BYTES) {
            omitidos.push({ ruta: rutaNorm, motivo: `contenido > 200 KB (${bytes} bytes)` });
            continue;
        }

        if (esBinario(contenido)) {
            omitidos.push({ ruta: rutaNorm, motivo: "contenido binario (NUL)" });
            continue;
        }

        const hash = sha256Texto(contenido);
        ramas.push({
            rama: rutaNorm,
            tipo: tipoCanal,
            archivo: rutaNorm,
            scope: "canal",
            hash,
            status: "ok",
        });
    }

    ramas.sort((a, b) => a.archivo.localeCompare(b.archivo));
    omitidos.sort((a, b) => a.ruta.localeCompare(b.ruta));

    return { canal, ramas, omitidos };
}