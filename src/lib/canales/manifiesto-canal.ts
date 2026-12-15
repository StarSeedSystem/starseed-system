import { MemoryRootBranch } from "../memorias/memory-root";
import { sha256Texto } from "./propuesta-cambio";
import { nombreProhibido } from "./espacio-canal";
import { BRANCH_TIPOS, type BranchTipo } from "../memory-sync/manifest";

/**
 * Genera el manifiesto de un canal a partir de sus archivos.
 * Asume que el `scope` para un canal es "canal".
 */
export function manifiestoDeCanal(
  canal: string,
  archivos: { ruta: string; contenido: string }[]
): {
  canal: string;
  ramas: MemoryRootBranch[];
  omitidos: { ruta: string; motivo: string }[];
} {
  const ramasMap: Map<string, MemoryRootBranch> = new Map();
  const omitidos: { ruta: string; motivo: string }[] = [];

  // Ordenamos para procesar de forma determinista y permitir que gane la última ruta
  const archivosOrdenados = [...archivos].sort((a, b) => a.ruta.localeCompare(b.ruta));

  for (const archivo of archivosOrdenados) {
    const { ruta, contenido } = archivo;

    // 1. Validaciones
    if (ruta.includes("..")) {
      omitidos.push({ ruta, motivo: "Ruta con '..' no permitida" });
      continue;
    }

    const nombreArchivo = ruta.split("/").pop() || "";
    if (nombreProhibido(nombreArchivo)) {
      omitidos.push({ ruta, motivo: "Nombre prohibido" });
      continue;
    }

    if (contenido.includes("\u0000")) {
      omitidos.push({ ruta, motivo: "Archivo binario (contiene NUL)" });
      continue;
    }

    if (new TextEncoder().encode(contenido).length > 200 * 1024) {
      omitidos.push({ ruta, motivo: "Contenido excede 200 KB" });
      continue;
    }

    // 2. Normalización de rama (ruta normalizada)
    const rama = ruta.replace(/\/+/g, "/").replace(/\/$/, "");

    // 3. Determinación de tipo (usamos 'memory' como el más adecuado para canal)
    const tipo: BranchTipo = "memory";

    // 4. Hash
    const hash = sha256Texto(contenido);

    // 5. Agregar/Actualizar (gana la última ruta)
    ramasMap.set(rama, {
      rama,
      tipo,
      archivo: ruta,
      scope: "canal",
      hash,
      status: "ok",
    });
  }

  return {
    canal,
    ramas: Array.from(ramasMap.values()),
    omitidos,
  };
}
