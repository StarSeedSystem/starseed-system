export type EstadoMedio = "ausente" | "otro-disco" | "sin-imagen" | "listo";

export interface PlanPruebaEspacio {
  medioId: string;
  declaradoGb: number;
  reservaGb: number;
  cuotaGb: number;
}

export interface ResultadoPruebaEspacio {
  estado: EstadoMedio;
  medidoGb: number;
  discrepanciaGb: number;
  motivo: string;
}

export interface OfertaRecortada {
  ofertaGb: number;
  recortada: boolean;
  motivo: string;
}

export function planPruebaEspacio(
  entrada: { medioId: string; declaradoGb: number; reservaGb?: number; cuotaGb?: number }
): PlanPruebaEspacio {
  const { medioId, declaradoGb, reservaGb = 10, cuotaGb } = entrada;
  if (declaradoGb <= 0) throw new Error("declaradoGb debe ser > 0");
  if (reservaGb >= declaradoGb) throw new Error("reservaGb debe ser < declaradoGb");
  const cuotaDefecto = declaradoGb - reservaGb;
  const cuotaFinal = cuotaGb ?? cuotaDefecto;
  if (cuotaFinal > declaradoGb - reservaGb) throw new Error("cuotaGb no puede exceder declaradoGb - reservaGb");
  return { medioId, declaradoGb, reservaGb, cuotaGb: cuotaFinal };
}

export function evaluarPruebaEspacio(
  plan: PlanPruebaEspacio,
  estado: EstadoMedio,
  medidoRaw: number
): ResultadoPruebaEspacio {
  if (estado === "ausente") {
    return { estado, medidoGb: 0, discrepanciaGb: plan.declaradoGb, motivo: "medio ausente" };
  }
  if (estado === "otro-disco") {
    return { estado, medidoGb: 0, discrepanciaGb: plan.declaradoGb, motivo: "otro disco" };
  }
  if (estado === "sin-imagen") {
    return { estado, medidoGb: 0, discrepanciaGb: plan.declaradoGb, motivo: "sin imagen" };
  }
  const medidoGb = Math.min(Math.max(0, medidoRaw), plan.declaradoGb);
  const discrepanciaGb = plan.declaradoGb - medidoGb;
  return { estado, medidoGb, discrepanciaGb, motivo: discrepanciaGb > 0 ? "discrepancia detectada" : "sin discrepancia" };
}

export function ofertaTrasMedicion(
  plan: PlanPruebaEspacio,
  resultado: ResultadoPruebaEspacio
): OfertaRecortada {
  if (resultado.estado !== "listo") {
    return { ofertaGb: 0, recortada: true, motivo: resultado.motivo };
  }
  const disponible = resultado.medidoGb - plan.reservaGb;
  if (disponible <= 0) {
    return { ofertaGb: 0, recortada: true, motivo: "Espacio reservado: no hay disponible" };
  }
  const ofertaGb = Math.min(disponible, plan.cuotaGb);
  const recortada = ofertaGb < plan.cuotaGb;
  const motivo = recortada ? "Discrepancia: oferta recortada" : "Sin discrepancia";
  return { ofertaGb, recortada, motivo };
}