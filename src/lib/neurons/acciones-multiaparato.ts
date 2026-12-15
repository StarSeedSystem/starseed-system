export type AccionNeurona = "notificar" | "llamar" | "recibir-archivo" | "abrir-app" | "sincronizar";

export type Alcance = "todos" | "mejor" | "este";

export interface AparatoCandidato {
  id: string;
  enLinea: boolean;
  enUso: boolean;
  bateriaPct?: number;
  cargando?: boolean;
  capacidades: string[];
}

const CAPACIDAD_POR_ACCION: Record<AccionNeurona, string | null> = {
  llamar: "audio",
  "recibir-archivo": "almacenamiento",
  "abrir-app": "pantalla",
  notificar: "pantalla",
  sincronizar: null,
};

function tieneCapacidad(aparato: AparatoCandidato, accion: AccionNeurona): boolean {
  const requerida = CAPACIDAD_POR_ACCION[accion];
  if (!requerida) return true;
  return aparato.capacidades.includes(requerida);
}

function puntuarMejor(aparato: AparatoCandidato): number {
  let score = 0;
  if (aparato.enUso) score += 1000;
  if (aparato.cargando || (aparato.bateriaPct ?? 0) >= 30) score += 100;
  score += aparato.capacidades.length;
  return score;
}

export function aparatosParaAccion(
  accion: AccionNeurona,
  alcance: Alcance,
  aparatos: readonly AparatoCandidato[],
  esteId: string,
): { destino: string[]; omitidos: { id: string; motivo: string }[] } {
  const enLinea = aparatos.filter((a) => a.enLinea);
  const fueraDeLinea = aparatos.filter((a) => !a.enLinea);

  const omitidos: { id: string; motivo: string }[] = [];

  for (const a of fueraDeLinea) {
    omitidos.push({ id: a.id, motivo: "Sin conexión" });
  }

  if (alcance === "este") {
    const este = aparatos.find((a) => a.id === esteId);
    if (!este) {
      omitidos.push({ id: esteId, motivo: "No está en la lista" });
      return { destino: [], omitidos };
    }
    if (!este.enLinea) {
      return { destino: [], omitidos };
    }
    if (!tieneCapacidad(este, accion)) {
      omitidos.push({ id: este.id, motivo: "No puede hacerlo" });
      return { destino: [], omitidos };
    }
    return { destino: [este.id], omitidos };
  }

  if (alcance === "todos") {
    const destino: string[] = [];
    for (const a of enLinea) {
      if (tieneCapacidad(a, accion)) {
        destino.push(a.id);
      } else {
        omitidos.push({ id: a.id, motivo: "No puede hacerlo" });
      }
    }
    return { destino, omitidos };
  }

  if (alcance === "mejor") {
    const capaces = enLinea.filter((a) => tieneCapacidad(a, accion));
    for (const a of enLinea) {
      if (!tieneCapacidad(a, accion)) {
        omitidos.push({ id: a.id, motivo: "No puede hacerlo" });
      }
    }
    if (capaces.length === 0) {
      return { destino: [], omitidos };
    }
    capaces.sort((a, b) => {
      const sa = puntuarMejor(a);
      const sb = puntuarMejor(b);
      if (sa !== sb) return sb - sa;
      return a.id.localeCompare(b.id);
    });
    const mejor = capaces[0];
    for (const a of capaces) {
      if (a.id !== mejor.id) {
        omitidos.push({ id: a.id, motivo: "No es el mejor" });
      }
    }
    return { destino: [mejor.id], omitidos };
  }

  return { destino: [], omitidos };
}

export function textoAlcance(a: Alcance, n: number): string {
  if (a === "todos") {
    return n === 1 ? "Se enviará a 1 aparato." : `Se enviará a ${n} aparatos.`;
  }
  if (a === "mejor") {
    return "Se enviará al mejor aparato.";
  }
  return "Se enviará a este aparato.";
}

export function sinDestino(d: ReturnType<typeof aparatosParaAccion>): boolean {
  return d.destino.length === 0;
}