/**
 * Módulo de comparación y análisis de versiones para el detector de capas.
 * Sin dependencias externas (semver).
 */

export interface VersionInfo {
  mayor: number;
  menor: number;
  parche: number;
  etiqueta: string | null;
  numeroEtiqueta: number | null;
}

/**
 * Analiza un texto de versión y devuelve sus componentes o null si no es válido.
 * Acepta formatos como "0.5.1", "0.5.1-prueba.86" y "v2.5.0".
 */
export function analizarVersion(texto: string): VersionInfo | null {
  if (typeof texto !== "string") return null;
  const limpio = texto.trim();
  // Regex para formato [v]X.Y.Z[-etiqueta[.numero]]
  const regex = /^v?(\d+)\.(\d+)\.(\d+)(?:-([a-zA-Z0-9_-]+?)(?:\.(\d+))?)?$/;
  const match = limpio.match(regex);
  if (!match) return null;

  const mayor = parseInt(match[1], 10);
  const menor = parseInt(match[2], 10);
  const parche = parseInt(match[3], 10);
  let etiqueta: string | null = match[4] || null;
  let numeroEtiqueta: number | null = match[5] ? parseInt(match[5], 10) : null;

  // Si hay etiqueta pero el formato era p.ej. -prueba86 sin punto previo para número
  if (etiqueta && numeroEtiqueta === null) {
    const subMatch = etiqueta.match(/^([a-zA-Z0-9_-]+?)(\d+)$/);
    if (subMatch) {
      etiqueta = subMatch[1];
      numeroEtiqueta = parseInt(subMatch[2], 10);
    }
  }

  return {
    mayor,
    menor,
    parche,
    etiqueta,
    numeroEtiqueta,
  };
}

/**
 * Compara dos versiones. Devuelve -1 si a < b, 0 si a === b, 1 si a > b.
 * Lanza un Error en español si alguna de las dos no es válida.
 * Una versión con etiqueta va antes que la misma sin etiqueta,
 * y las etiquetas se comparan por número (ej. .86 va después de .9).
 */
export function compararVersiones(a: string, b: string): -1 | 0 | 1 {
  const va = analizarVersion(a);
  const vb = analizarVersion(b);

  if (!va || !vb) {
    throw new Error(`Versión no válida: ${!va ? a : b}`);
  }

  if (va.mayor !== vb.mayor) return va.mayor > vb.mayor ? 1 : -1;
  if (va.menor !== vb.menor) return va.menor > vb.menor ? 1 : -1;
  if (va.parche !== vb.parche) return va.parche > vb.parche ? 1 : -1;

  // Misma versión base X.Y.Z
  const tieneEtiquetaA = va.etiqueta !== null;
  const tieneEtiquetaB = vb.etiqueta !== null;

  if (!tieneEtiquetaA && !tieneEtiquetaB) return 0;
  if (tieneEtiquetaA && !tieneEtiquetaB) return -1; // Con etiqueta va antes que sin etiqueta
  if (!tieneEtiquetaA && tieneEtiquetaB) return 1;  // Sin etiqueta va después que con etiqueta

  // Ambas tienen etiqueta. Comparamos etiqueta por nombre o número
  if (va.etiqueta !== vb.etiqueta) {
    return (va.etiqueta as string) > (vb.etiqueta as string) ? 1 : -1;
  }

  const numA = va.numeroEtiqueta ?? 0;
  const numB = vb.numeroEtiqueta ?? 0;

  if (numA !== numB) return numA > numB ? 1 : -1;

  return 0;
}

/**
 * Devuelve la mayor de las versiones disponibles si es posterior a la instalada,
 * ignorando las inválidas y listas vacías.
 */
export function hayNueva(instalada: string, disponibles: string[]): string | null {
  if (!Array.isArray(disponibles) || disponibles.length === 0) return null;
  const vInst = analizarVersion(instalada);
  if (!vInst) return null;

  let mayorValida: string | null = null;

  for (const disp of disponibles) {
    const vDisp = analizarVersion(disp);
    if (!vDisp) continue;

    try {
      if (compararVersiones(disp, instalada) === 1) {
        if (!mayorValida || compararVersiones(disp, mayorValida) === 1) {
          mayorValida = disp;
        }
      }
    } catch {
      // Ignorar versiones inválidas en la comparación
    }
  }

  return mayorValida;
}
