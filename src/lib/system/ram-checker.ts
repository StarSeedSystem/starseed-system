// Detector puro de memoria RAM del sistema para selección de modelos Bonsai.
// Lee RAM total y disponible (vm_stat en macOS, /proc/meminfo en Linux),
// calcula umbral de seguridad del 20% y recomienda modelo según disponibilidad.
// Sin red, sin credenciales, sin efectos secundarios.

import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { platform } from "node:process";

/** Información de memoria RAM del sistema. */
export interface RAMInfo {
  /** Memoria total del sistema en MB. */
  totalMB: number;
  /** Memoria disponible para aplicaciones en MB. */
  disponibleMB: number;
  /** Umbral de seguridad (20% de la RAM total) en MB. */
  umbralMB: number;
  /** Modelo Bonsai recomendado según RAM disponible, o null si insuficiente. */
  modeloRecomendado: string | null;
}

/** Modelos Bonsai disponibles ordenados por requisito de RAM. */
const MODELOS_BONSAI: readonly { minimoMB: number; nombre: string }[] = [
  { minimoMB: 12288, nombre: "bonsai-27b" }, // >= 12GB
  { minimoMB: 8192, nombre: "bonsai-9b" },   // >= 8GB
  { minimoMB: 4096, nombre: "bonsai-4b" },   // >= 4GB
  { minimoMB: 2048, nombre: "bonsai-2b" },   // >= 2GB
] as const;

/** Parsea la salida de `vm_stat` en macOS y devuelve { totalMB, disponibleMB }. */
export function parseMacOSMemInfo(salida: string): { totalMB: number; disponibleMB: number } {
  const lineas = salida.trim().split("\n");
  if (lineas.length < 2) throw new Error("Salida de vm_stat inválida: muy corta");

  // Primera línea: "Mach Virtual Memory Statistics: (page size of 4096 bytes)"
  const coincidenciaPageSize = lineas[0].match(/page size of (\d+) bytes/i);
  if (!coincidenciaPageSize) throw new Error("No se encontró el tamaño de página en vm_stat");
  const pageSize = Number(coincidenciaPageSize[1]);

  const obtenerPaginas = (etiqueta: string): number => {
    const linea = lineas.find((l) => l.startsWith(etiqueta));
    if (!linea) return 0;
    const match = linea.match(/:\s+(\d+)\.?/);
    return match ? Number(match[1]) : 0;
  };

  const free = obtenerPaginas("Pages free");
  const inactive = obtenerPaginas("Pages inactive");
  const speculative = obtenerPaginas("Pages speculative");
  const purgeable = obtenerPaginas("Pages purgeable");
  const wired = obtenerPaginas("Pages wired down");
  const active = obtenerPaginas("Pages active");

  const totalPaginas = free + inactive + speculative + purgeable + wired + active;
  const disponiblePaginas = free + inactive + speculative + purgeable;

  const totalMB = Math.round((totalPaginas * pageSize) / (1024 * 1024));
  const disponibleMB = Math.round((disponiblePaginas * pageSize) / (1024 * 1024));

  return { totalMB, disponibleMB };
}

/** Parsea la salida de `/proc/meminfo` en Linux y devuelve { totalMB, disponibleMB }. */
export function parseLinuxMemInfo(salida: string): { totalMB: number; disponibleMB: number } {
  const lineas = salida.trim().split("\n");
  const valores: Record<string, number> = {};

  for (const linea of lineas) {
    const match = linea.match(/^(\w+):\s+(\d+)\s+kB/);
    if (match) {
      valores[match[1]] = Number(match[2]);
    }
  }

  const totalKB = valores.MemTotal;
  if (!totalKB || totalKB <= 0) throw new Error("MemTotal no encontrado o inválido en /proc/meminfo");

  let disponibleKB = valores.MemAvailable;
  if (!disponibleKB || disponibleKB <= 0) {
    // Fallback: MemFree + Buffers + Cached
    const free = valores.MemFree ?? 0;
    const buffers = valores.Buffers ?? 0;
    const cached = valores.Cached ?? 0;
    disponibleKB = free + buffers + cached;
  }

  const totalMB = Math.round(totalKB / 1024);
  const disponibleMB = Math.round(disponibleKB / 1024);

  return { totalMB, disponibleMB };
}

/** Calcula el umbral de seguridad (20% de la RAM total). */
export function calculateThreshold(totalMB: number): number {
  return Math.floor(totalMB * 0.2);
}

/** Selecciona el modelo Bonsai recomendado según la RAM disponible. */
export function getModelForRAM(ramInfo: RAMInfo): string | null {
  const { disponibleMB } = ramInfo;

  if (disponibleMB < 2048) return null;

  for (const modelo of MODELOS_BONSAI) {
    if (disponibleMB >= modelo.minimoMB) return modelo.nombre;
  }

  return null; // No debería llegar aquí si disponibleMB >= 2048
}

/** Obtiene la información de RAM del sistema actual. */
export async function getRAMInfo(): Promise<RAMInfo> {
  const sistema = platform();

  let totalMB: number;
  let disponibleMB: number;

  if (sistema === "darwin") {
    const salida = await new Promise<string>((resolve, reject) => {
      execFile("vm_stat", [], (error, stdout, stderr) => {
        if (error) reject(new Error(`Error ejecutando vm_stat: ${error.message}`));
        else if (stderr) reject(new Error(`vm_stat stderr: ${stderr}`));
        else resolve(stdout);
      });
    });
    ({ totalMB, disponibleMB } = parseMacOSMemInfo(salida));
  } else if (sistema === "linux") {
    const salida = await readFile("/proc/meminfo", "utf-8");
    ({ totalMB, disponibleMB } = parseLinuxMemInfo(salida));
  } else {
    throw new Error(`Plataforma no soportada: ${sistema}. Solo macOS (darwin) y Linux.`);
  }

  const umbralMB = calculateThreshold(totalMB);
  const modeloRecomendado = getModelForRAM({ totalMB, disponibleMB, umbralMB, modeloRecomendado: null });

  return { totalMB, disponibleMB, umbralMB, modeloRecomendado };
}
