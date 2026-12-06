/**
 * ═══════════════════════════════════════════════════════════════════════════
 * GUARDIA DE MEMORIA PARA CARGA DE MODELOS
 * ---------------------------------------------------------------------------
 * Verifica si hay suficiente memoria para cargar un modelo dado el estado actual.
 * ---------------------------------------------------------------------------
 * SOP: memory/orquestacion-economica.md §· regla de capacidad; diseño: φ, Fibonacci,
 * geometría sagrada. Nunca `any`, textos UI en español con acentos, cursor-pointer en lo
 * clicable. ≤120 líneas.
 * ════════════════════════════════════════════════════════════════════════════
 */

export interface EstadoMemoria {
  totalGb: number;
  libreGb: number;
  intercambioUsadoGb: number;
  intercambioTotalGb: number;
}

/** Redondea a 2 decimales. */
const redondear2 = (n: number): number => Math.round(n * 100) / 100;

/** Margen por defecto en GB. */
const MARGEN_DEFECTO = 1.5;

/**
 * Evalúa si un modelo puede cargarse dado el estado de memoria.
 *
 * @param estado - Estado actual de memoria (total, libre, intercambio usado/total)
 * @param modeloGb - Tamaño del modelo en GB a cargar
 * @param margen - Margen de seguridad en GB (default 1.5)
 * @returns Objeto con `permitido`, `libreTrasCargaGb` y `razon`
 *
 * Razonamiento (orden de prioridad):
 * 1. Entrada inválida: números negativos o no finitos → `entrada-invalida`
 * 2. Intercambio lleno: >90% de uso del intercambio → `intercambio-lleno`
 * 3. Sin margen: `libre - modelo < margen` → `sin-margen`
 * 4. Cabe: `permitido: true`, `libreTrasCargaGb` redondeado a 2 decimales, `razon: "cabe"`
 */
export function puedeCargar(
  estado: EstadoMemoria,
  modeloGb: number,
  margenGb: number = MARGEN_DEFECTO
): { permitido: boolean; libreTrasCargaGb: number; razon: "cabe" | "sin-margen" | "intercambio-lleno" | "entrada-invalida" } {
  // 1. Validar entradas: negativas o no finitas
  if (
    !isFinite(estado.totalGb) ||
    !isFinite(estado.libreGb) ||
    !isFinite(estado.intercambioUsadoGb) ||
    !isFinite(estado.intercambioTotalGb) ||
    !isFinite(modeloGb)
  ) {
    return { permitido: false, libreTrasCargaGb: 0, razon: "entrada-invalida" };
  }

  if (modeloGb < 0 || estado.libreGb < 0 || estado.totalGb < 0) {
    return { permitido: false, libreTrasCargaGb: 0, razon: "entrada-invalida" };
  }

  // Evitar división por cero en el check de intercambio
  const intercambioTotal = estado.intercambioTotalGb > 0 ? estado.intercambioTotalGb : 1;

  // 2. Verificar si el intercambio está lleno (>90%)
  const intercambioPorcentaje = (estado.intercambioUsadoGb / intercambioTotal) * 100;
  if (intercambioPorcentaje > 90) {
    const libreTrasCarga = redondear2(estado.libreGb - modeloGb);
    return {
      permitido: false,
      libreTrasCargaGb: libreTrasCarga,
      razon: "intercambio-lleno",
    };
  }

  // 3. Verificar si hay suficiente margen libre
  const espacioLibreDespues = estado.libreGb - modeloGb;
  if (espacioLibreDespues < margenGb) {
    const libreTrasCarga = redondear2(espacioLibreDespues);
    return {
      permitido: false,
      libreTrasCargaGb: libreTrasCarga,
      razon: "sin-margen",
    };
  }

  // 4. Cabe dentro de la memoria
  const libreTrasCarga = redondear2(espacioLibreDespues);
  return {
    permitido: true,
    libreTrasCargaGb: libreTrasCarga,
    razon: "cabe",
  };
}

export { MARGEN_DEFECTO };