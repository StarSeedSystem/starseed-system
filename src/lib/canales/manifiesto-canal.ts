import { MemoryRootBranch } from "@/lib/memorias/memory-root";
import { BRANCH_TIPOS, type BranchTipo } from "@/lib/memory-sync/manifest";
import { sha256Texto } from "./propuesta-cambio";
import { nombreProhibido } from "./espacio-canal";

const TOPE_BYTES = 200 * 1024;

/**
 * Convierte los archivos de un canal en ramas de un MemoryRoot.
 * Usa 'memory' como tipo por defecto porque los archivos de canal son memorias
 * genéricas del proyecto (no son soul, skill, dream, task, etc. específicos).
 */
export function manifiestoDeCanal(
  canal: string,
  archivos: { ruta: string; contenido: string }[]
): { canal: string; ramas: MemoryRootBranch[]; omitidos: { ruta: string; motivo: string }[] } {
  const vistos = new Map<string, { ruta: string; contenido: string }>();
  
  for (const archivo of archivos) {
    const rutaNormalizada = normalizarRuta(archivo.ruta);
    vistos.set(rutaNormalizada, { ruta: rutaNormalizada, contenido: archivo.contenido });
  }

  const ramas: MemoryRootBranch[] = [];
  const omitidos: { ruta: string; motivo: string }[] = [];

  for (const [rutaNormalizada, { contenido }] of vistos) {
    const validacion = validarArchivo(rutaNormalizada, contenido);
    if (!validacion.ok) {
      omitidos.push({ ruta: rutaNormalizada, motivo: validacion.motivo ?? "error desconocido" });
      continue;
    }

    const hash = sha256Texto(contenido);
    const tipo: BranchTipo = "memory"; // Tipo genérico para archivos de canal
    
    ramas.push({
      rama: rutaNormalizada,
      tipo,
      archivo: rutaNormalizada,
      scope: canal as string,
      hash,
      status: "ok",
    });
  }

  // Orden determinista por ruta
  ramas.sort((a, b) => a.archivo.localeCompare(b.archivo));
  omitidos.sort((a, b) => a.ruta.localeCompare(b.ruta));

  return { canal, ramas, omitidos };
}

function normalizarRuta(ruta: string): string {
  return ruta.replace(/\\/g, "/").replace(/\/\.?\//g, "/").replace(/\/+/g, "/");
}

function validarArchivo(ruta: string, contenido: string): { ok: boolean; motivo?: string } {
  // Nombre prohibido (incluye .env)
  const segmentos = ruta.split("/");
  for (const segmento of segmentos) {
    if (nombreProhibido(segmento)) {
      return { ok: false, motivo: `nombre prohibido: ${segmento}` };
    }
  }

  // Rutas con ..
  if (ruta.includes("..")) {
    return { ok: false, motivo: "ruta con '..'" };
  }

  // Contenido > 200 KB
  const bytes = new TextEncoder().encode(contenido).length;
  if (bytes > TOPE_BYTES) {
    return { ok: false, motivo: `contenido de ${bytes} bytes supera 200 KB` };
  }

  // Binario (contiene NUL)
  if (contenido.includes("\u0000")) {
    return { ok: false, motivo: "contenido binario (NUL)" };
  }

  return { ok: true };
}