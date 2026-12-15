/**
 * Convierte los archivos de un canal en ramas del manifiesto de memoria (MemoryRootBranch).
 * Módulo puro: sin Node, sin red, sin disco.
 */
import { MemoryRootBranch, BranchTipo } from "@/lib/memorias/memory-root";
import { BRANCH_TIPOS } from "@/lib/memory-sync/manifest";
import { sha256Texto } from "./propuesta-cambio";
import { nombreProhibido, rutaPermitida } from "./espacio-canal";

const TOPE_BYTES = 200 * 1024;

/**
 * Resultado de convertir archivos de un canal a ramas del manifiesto.
 */
export interface ManifiestoDeCanalResultado {
  canal: string;
  ramas: MemoryRootBranch[];
  omitidos: { ruta: string; motivo: string }[];
}

/**
 * Normaliza una ruta: barras hacia adelante, sin segmentos "." ni "..", sin barra inicial.
 */
function normalizarRuta(ruta: string): string {
  return ruta
    .replace(/\\/g, "/")
    .split("/")
    .filter((s) => s !== "" && s !== ".")
    .join("/");
}

/**
 * Determina el tipo de rama (BranchTipo) a partir de la ruta del archivo.
 * Usa el primer segmento de la ruta normalizada como candidato de tipo.
 * Si no coincide con BRANCH_TIPOS, cae en "memory".
 */
function tipoDeRuta(rutaNormalizada: string): BranchTipo {
  const primerSegmento = rutaNormalizada.split("/")[0]?.toLowerCase() ?? "";
  if ((BRANCH_TIPOS as readonly string[]).includes(primerSegmento)) {
    return primerSegmento as BranchTipo;
  }
  return "memory";
}

/**
 * Determina el scope para una rama de canal.
 * Como los archivos vienen de un canal, usamos "canal" como scope.
 * MemoryRootBranch permite scope como string opcional sin enum fijo.
 */
function scopeParaCanal(): string {
  return "canal";
}

/**
 * Verifica si el contenido es binario (contiene byte NUL).
 */
function esBinario(contenido: string): boolean {
  return contenido.includes("\u0000");
}

/**
 * Convierte los archivos de un canal en ramas del manifiesto de memoria.
 *
 * @param canal - Identificador del canal (p. ej. "principal", "general", "audiovisual", "contactos")
 * @param archivos - Array de objetos con ruta y contenido del archivo
 * @returns Objeto con el canal, las ramas válidas y los omitidos con su motivo
 *
 * Reglas de filtrado:
 * - Nombres prohibidos (nombreProhibido) → omitido
 * - Rutas con ".." → omitido
 * - Contenido > 200 KB → omitido
 * - Contenido binario (NUL) → omitido
 * - Orden determinista por ruta normalizada
 * - Sin duplicados: si una ruta se repite, gana la última
 */
export function manifiestoDeCanal(
  canal: string,
  archivos: { ruta: string; contenido: string }[]
): ManifiestoDeCanalResultado {
  const ramasMap = new Map<string, MemoryRootBranch>();
  const omitidos: { ruta: string; motivo: string }[] = [];

  for (const { ruta, contenido } of archivos) {
    const rutaNormalizada = normalizarRuta(ruta);

    // Validaciones de filtrado
    if (ruta.includes("..")) {
      omitidos.push({ ruta, motivo: "ruta con «..»" });
      continue;
    }

    const segmentos = rutaNormalizada.split("/");
    if (segmentos.some((s) => nombreProhibido(s))) {
      omitidos.push({ ruta, motivo: "nombre prohibido" });
      continue;
    }

    if (new TextEncoder().encode(contenido).length > TOPE_BYTES) {
      omitidos.push({ ruta, motivo: "contenido supera 200 KB" });
      continue;
    }

    if (esBinario(contenido)) {
      omitidos.push({ ruta, motivo: "contenido binario" });
      continue;
    }

    // Validar que la ruta esté permitida en el canal
    if (!rutaPermitida(canal, rutaNormalizada)) {
      omitidos.push({ ruta, motivo: "fuera de las carpetas de este canal" });
      continue;
    }

    // Construir la rama
    const tipo = tipoDeRuta(rutaNormalizada);
    const hash = sha256Texto(contenido);
    const scope = scopeParaCanal();

    const rama: MemoryRootBranch = {
      rama: rutaNormalizada,
      tipo,
      archivo: rutaNormalizada,
      scope,
      hash,
      status: "ok",
    };

    // Sobrescribe si ya existía (última gana)
    ramasMap.set(rutaNormalizada, rama);
  }

  // Orden determinista por ruta
  const ramasOrdenadas = Array.from(ramasMap.values()).sort((a, b) =>
    a.rama.localeCompare(b.rama)
  );

  return {
    canal,
    ramas: ramasOrdenadas,
    omitidos,
  };
}