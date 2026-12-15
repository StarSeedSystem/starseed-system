import { CapaTransmision, Piso, AsignacionPiso } from "./tipos";

export type ParchePiso = Partial<AsignacionPiso>;
export type { CapaTransmision };

export const CAPAS: { id: CapaTransmision; nombre: string; explicacion: string }[] = [
  { id: "organos", nombre: "Órganos", explicacion: "Estructuras base de soporte." },
  { id: "neuronas", nombre: "Neuronas", explicacion: "Conexiones de procesamiento activo." },
  { id: "nodos", nombre: "Nodos", explicacion: "Puntos de convergencia lógica." },
  { id: "agentes", nombre: "Agentes", explicacion: "Unidades de acción autónoma." },
  { id: "procesos", nombre: "Procesos", explicacion: "Flujos de ejecución temporal." },
  { id: "senales", nombre: "Señales", explicacion: "Impulsos de comunicación directa." },
];

export function asignar(
  piso: Piso,
  cambio: { nodosIds?: string[]; neuronasIds?: string[]; capaTransmision?: CapaTransmision | null },
  disponibles: { nodosIds: string[]; neuronasIds: string[] }
): { ok: true; parche: ParchePiso } | { ok: false; motivo: string } {
  const parche: ParchePiso = {};

  if (cambio.nodosIds !== undefined) {
    for (const id of cambio.nodosIds) {
      if (!disponibles.nodosIds.includes(id)) {
        return { ok: false, motivo: `El nodo ${id} no existe.` };
      }
    }
    parche.nodosIds = Array.from(new Set(cambio.nodosIds)).slice(0, 50);
  }

  if (cambio.neuronasIds !== undefined) {
    for (const id of cambio.neuronasIds) {
      if (!disponibles.neuronasIds.includes(id)) {
        return { ok: false, motivo: `La neurona ${id} no existe.` };
      }
    }
    parche.neuronasIds = Array.from(new Set(cambio.neuronasIds)).slice(0, 50);
  }

  if (cambio.capaTransmision !== undefined) {
    if (cambio.capaTransmision !== null && !CAPAS.some((c) => c.id === cambio.capaTransmision)) {
      return { ok: false, motivo: "Capa desconocida." };
    }
    parche.capaTransmision = cambio.capaTransmision ?? undefined;
  }

  return { ok: true, parche };
}

export function resumirAsignacion(piso: Piso): string {
  const { nodosIds, neuronasIds, capaTransmision } = piso.asignacion;
  const tieneNodos = nodosIds.length > 0;
  const tieneNeuronas = neuronasIds.length > 0;

  if (!tieneNodos && !tieneNeuronas && !capaTransmision) {
    return "Sin asignar";
  }

  const partes = [];
  if (tieneNodos) {
    partes.push(`${nodosIds.length} nodo${nodosIds.length > 1 ? "s" : ""}`);
  }
  if (tieneNeuronas) {
    partes.push(`${neuronasIds.length} neurona${neuronasIds.length > 1 ? "s" : ""}`);
  }

  const resumen = partes.join(", ");
  const capaNombre = CAPAS.find((c) => c.id === capaTransmision)?.nombre.toLowerCase() || "";
  return `${resumen}${capaNombre ? ` · capa ${capaNombre}` : ""}`;
}

export function pisosSinAsignar(e: { pisos: Piso[] }): string[] {
  return e.pisos
    .filter(
      (p) =>
        p.asignacion.nodosIds.length === 0 &&
        p.asignacion.neuronasIds.length === 0 &&
        !p.asignacion.capaTransmision
    )
    .map((p) => p.id);
}
