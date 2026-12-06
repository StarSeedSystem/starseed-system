/**
 * Utilidades puras de memoria (CPD1202 · capacidad-1002).
 *
 * Sin `node:*`, sin red, sin disco: las usa el guardián de Bonsai y cualquier
 * medidor del OS (navegador o servidor). Todo es TOTAL: un dato sucio se
 * sanea, la función nunca lanza.
 */

/** Bytes en un megabyte binario. */
export const BYTES_POR_MB = 1024 * 1024;

/** Megabytes en un gigabyte binario. */
export const MB_POR_GB = 1024;

/** Presión de memoria de la neurona según lo que queda libre. */
export type PresionMemoria = "baja" | "media" | "alta";

/** ¿Es un número de MB usable (finito y no negativo)? */
export function esMemoriaValida(mb: unknown): mb is number {
  return typeof mb === "number" && Number.isFinite(mb) && mb >= 0;
}

/**
 * Normaliza un valor de RAM en MB: `null`, `undefined`, `NaN`, negativo o
 * infinito se quedan en 0 (no hay memoria libre medida).
 */
export function normalizarMemoriaMB(mb: number | null | undefined): number {
  if (!esMemoriaValida(mb)) return 0;
  return mb;
}

/** Bytes → MB (redondeado al entero). */
export function bytesAMb(bytes: number): number {
  if (!esMemoriaValida(bytes)) return 0;
  return Math.round(bytes / BYTES_POR_MB);
}

/** MB → bytes. */
export function mbABytes(mb: number): number {
  return Math.round(normalizarMemoriaMB(mb) * BYTES_POR_MB);
}

/** MB → GB con una cifra decimal. */
export function mbAGb(mb: number): number {
  return Math.round((normalizarMemoriaMB(mb) / MB_POR_GB) * 10) / 10;
}

/**
 * Presión de memoria: con el total conocido se mide en proporción (menos del
 * 15 % libre es presión baja); sin total se estima con absolutos (menos de
 * 1 000 MB, baja; menos de 4 000 MB, media; el resto, alta).
 */
export function presionMemoria(libreMB: number, totalMB?: number | null): PresionMemoria {
  const libre = normalizarMemoriaMB(libreMB);
  if (esMemoriaValida(totalMB) && totalMB > 0) {
    const proporcion = libre / totalMB;
    if (proporcion < 0.15) return "baja";
    if (proporcion < 0.35) return "media";
    return "alta";
  }
  if (libre < 1000) return "baja";
  if (libre < 4000) return "media";
  return "alta";
}

/** Texto corto en español: «512 MB», «1,2 GB». */
export function describirMemoria(mb: number): string {
  const libre = normalizarMemoriaMB(mb);
  if (libre < MB_POR_GB) return `${Math.round(libre)} MB`;
  const gb = Math.round((libre / MB_POR_GB) * 10) / 10;
  return `${String(gb).replace(".", ",")} GB`;
}
