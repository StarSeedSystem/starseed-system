/**
 * StarSeed OS — CONSENTIMIENTO Y HUELLA DE DESCARGA DE MODELO (CTR1202D).
 * ============================================================================
 * Módulo PURO: formatea tamaño, genera texto de consentimiento y compara huellas.
 * Sin React, sin `window`, sin I/O, sin crypto, sin fs. Funciones totales y defensivas.
 * ============================================================================
 */

/** Formatea bytes a cadena legible en español con separador decimal coma.
 * Usa umbrales progresivos: GB (>0.5 MB (>0.5 KB (>0.5 bytes).
 * Ejemplos: `5,99 GB`, `550 MB`, `0,63 GB`, `0 B`.
 */
export function formatearTamano(bytes: number): string {
  if (bytes === 0) return "0 B";

  // Intenta GB primero (umbral > 0.5 GB para incluir valores fraccionarios)
  const gb = bytes / (1024 * 1024 * 1024);
  if (gb > 0.5) {
    const formatted = gb.toFixed(2).replace(".", ",");
    return decimalAFormato(formatted) + " GB";
  }

  // Luego MB (umbral > 0.5 MB)
  const mb = bytes / (1024 * 1024);
  if (mb > 0.5) {
    const formatted = mb.toFixed(2).replace(".", ",");
    return decimalAFormato(formatted) + " MB";
  }

  // Luego KB (umbral > 0.5 KB)
  const kb = bytes / 1024;
  if (kb > 0.5) {
    const formatted = kb.toFixed(2).replace(".", ",");
    return decimalAFormato(formatted) + " KB";
  }

  // Bytes
  return `${bytes} B`;
}

/** Elimina ceros posteriores después de la coma decimal, pero mantiene al menos un dígito. */
function decimalAFormato(formatted: string): string {
  const punto = formatted.indexOf(",");
  if (punto === -1) return formatted;
  const enteros = formatted.substring(0, punto);
  const decimales = formatted.substring(punto + 1);
  // Elimina ceros posteriores del parte decimal
  const decimalesLimpios = decimales.replace(/0+$/, "");
  // Si quitamos todo el parte decimal, devolver solo los enteros
  if (decimalesLimpios.length === 0) return enteros;
  return enteros + "," + decimalesLimpios;
}

/** Genera una frase clara y sin jerga indicando el tamaño del modelo. */
export function textoConsentimiento({
  nombre,
  bytes,
  licencia,
}: {
  nombre: string;
  bytes: number;
  licencia: string;
}): string {
  const tamano = formatearTamano(bytes);
  return `El modelo ${nombre} tiene un tamaño de ${tamano}. ¿Consiente usted la instalación bajo la licencia ${licencia}?`;
}

/** Compara huellas SHA-256 hexadecimales.
 * - Si `calculada` es nulo → 'pendiente'.
 * - Si Alguna de las huellas no tiene longitud 64 → 'distinta'.
 * - Si coinciden (case-insensitive) → 'verificada'.
 * - Si no coinciden → 'distinta'.
 */
export function estadoHuella(
  esperada: string,
  calculada: string | null,
): 'verificada' | 'distinta' | 'pendiente' {
  if (calculada === null) return "pendiente";
  if (esperada.length !== 64 || calculada.length !== 64) return "distinta";
  if (esperada.toLowerCase() === calculada.toLowerCase()) return "verificada";
  return "distinta";
}