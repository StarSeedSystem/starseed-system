/**
 * guardia-memoria · decide si una neurona puede cargar un modelo ahora mismo (BK1002 · capacidad-1002).
 * Módulo puro: sin red, sin disco, sin credenciales.
 */

export type Veredicto = "admitir" | "esperar" | "ceder-a-la-malla";

export interface EstadoMemoria {
  ramTotalGb: number;
  ramLibreGb: number;
  swapUsadoGb: number;
  procesosPesados: number;
}

export const MARGEN_MINIMO_GB = 1.5;

function esNumeroFinito(valor: number): boolean {
  return Number.isFinite(valor);
}

function redondearADosDecimales(valor: number): number {
  return Math.round(valor * 100) / 100;
}

export function evaluarCarga(
  estado: EstadoMemoria,
  necesitaGb: number,
): { veredicto: Veredicto; holguraGb: number; motivo: string } {
  if (
    !esNumeroFinito(estado.ramTotalGb) ||
    !esNumeroFinito(estado.ramLibreGb) ||
    !esNumeroFinito(estado.swapUsadoGb) ||
    !esNumeroFinito(necesitaGb)
  ) {
    return { veredicto: "esperar", holguraGb: 0, motivo: "estado inválido" };
  }

  if (
    estado.ramTotalGb < 0 ||
    estado.ramLibreGb < 0 ||
    estado.swapUsadoGb < 0 ||
    necesitaGb < 0
  ) {
    return { veredicto: "esperar", holguraGb: 0, motivo: "estado inválido" };
  }

  const holguraGb = redondearADosDecimales(estado.ramLibreGb - necesitaGb - MARGEN_MINIMO_GB);

  if (holguraGb >= 0) {
    return { veredicto: "admitir", holguraGb, motivo: "cabe en la memoria disponible" };
  }

  const espacioSinMargen = estado.ramLibreGb - necesitaGb;

  if (espacioSinMargen >= 0) {
    return {
      veredicto: "esperar",
      holguraGb,
      motivo: `falta margen mínimo de ${MARGEN_MINIMO_GB} GB`,
    };
  }

  const swapLimite = 0.3 * estado.ramTotalGb;

  if (estado.swapUsadoGb > swapLimite) {
    return {
      veredicto: "ceder-a-la-malla",
      holguraGb,
      motivo: `swap supera el 30 % de la RAM (${estado.swapUsadoGb} GB de ${estado.ramTotalGb} GB)`,
    };
  }

  return { veredicto: "esperar", holguraGb, motivo: "no cabe en la memoria disponible" };
}

export function puedeCargarEnParalelo(
  estado: EstadoMemoria,
  necesitaGb: number,
  copias: number,
): boolean {
  if (!Number.isInteger(copias) || copias < 1 || copias > 4) {
    return false;
  }

  if (!esNumeroFinito(estado.ramLibreGb) || estado.ramLibreGb < 0) {
    return false;
  }

  if (!esNumeroFinito(necesitaGb) || necesitaGb < 0) {
    return false;
  }

  const espacioNecesario = necesitaGb * copias + MARGEN_MINIMO_GB;

  if (espacioNecesario > estado.ramLibreGb) {
    return false;
  }

  if (estado.procesosPesados >= 3) {
    return false;
  }

  return true;
}