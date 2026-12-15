import { MemoryRootBranch } from "@/lib/memorias/memory-root";
import { BRANCH_TIPOS, type BranchTipo } from "@/lib/memory-sync/manifest";
import { sha256Texto } from "./propuesta-cambio";
import { nombreProhibido } from "./espacio-canal";

const TOPE_BYTES = 200 * 1024;

export interface ArchivoCanal {
  ruta: string;
  contenido: string;
}

export interface ManifiestoCanalResultado {
  canal: string;
  ramas: MemoryRootBranch[];
  omitidos: { ruta: string; motivo: string }[];
}

function normalizarRuta(ruta: string): string {
  return ruta
    .replace(/\\/g, "/")
    .split("/")
    .filter((s) => s !== "" && s !== ".")
    .join("/");
}

function esBinario(contenido: string): boolean {
  return contenido.includes("\u0000");
}

function obtenerTipoParaCanal(): BranchTipo {
  return "memory";
}

export function manifiestoDeCanal(
  canal: string,
  archivos: ArchivoCanal[]
): ManifiestoCanalResultado {
  const vistos = new Map<string, ArchivoCanal>();
  const omitidos: { ruta: string; motivo: string }[] = [];

  for (const archivo of archivos) {
    const rutaNormalizada = normalizarRuta(archivo.ruta);

    if (rutaNormalizada.includes("..")) {
      omitidos.push({ ruta: archivo.ruta, motivo: "Ruta con «..» no permitida" });
      continue;
    }

    const segmentos = rutaNormalizada.split("/");
    const nombreArchivo = segmentos[segmentos.length - 1] || "";
    if (nombreProhibido(nombreArchivo)) {
      omitidos.push({ ruta: archivo.ruta, motivo: "Nombre de archivo prohibido" });
      continue;
    }

    if (new TextEncoder().encode(archivo.contenido).length > TOPE_BYTES) {
      omitidos.push({ ruta: archivo.ruta, motivo: `Contenido supera ${TOPE_BYTES / 1024} KB` });
      continue;
    }

    if (esBinario(archivo.contenido)) {
      omitidos.push({ ruta: archivo.ruta, motivo: "Archivo binario (contiene NUL)" });
      continue;
    }

    vistos.set(rutaNormalizada, { ruta: rutaNormalizada, contenido: archivo.contenido });
  }

  const rutasOrdenadas = Array.from(vistos.keys()).sort();
  const tipo = obtenerTipoParaCanal();

  const ramas: MemoryRootBranch[] = rutasOrdenadas.map((ruta) => {
    const archivo = vistos.get(ruta)!;
    return {
      rama: ruta,
      tipo,
      archivo: ruta,
      scope: "canal",
      hash: sha256Texto(archivo.contenido),
      status: "ok" as const,
    };
  });

  return { canal, ramas, omitidos };
}