import { CapaTransmision, AsignacionPiso, Piso, Edificio } from "./tipos";

export interface ParcheAsignacion {
  nodosIds?: string[];
  neuronasIds?: string[];
  capaTransmision?: CapaTransmision | null;
}

export interface CapaInfo {
  id: CapaTransmision;
  nombre: string;
  explicacion: string;
}

export const CAPAS: CapaInfo[] = [
  { id: "organos", nombre: "Órganos", explicacion: "Componentes estructurales básicos." },
  { id: "neuronas", nombre: "Neuronas", explicacion: "Unidades de procesamiento activo." },
  { id: "nodos", nombre: "Nodos", explicacion: "Puntos de conexión y enrutamiento." },
  { id: "agentes", nombre: "Agentes", explicacion: "Entidades autónomas de ejecución." },
  { id: "procesos", nombre: "Procesos", explicacion: "Tareas en ejecución actual." },
  { id: "senales", nombre: "Señales", explicacion: "Flujos de información en tiempo real." },
];

export function asignar(
  _piso: Piso,
  cambio: { nodosIds?: string[]; neuronasIds?: string[]; capaTransmision?: CapaTransmision | null },
  disponibles: { nodosIds: string[]; neuronasIds: string[] }
): { ok: true; parche: ParcheAsignacion } | { ok: false; motivo: string } {
  if (cambio.nodosIds) {
    if (cambio.nodosIds.length > 50) {
      return { ok: false, motivo: "Máximo 50 IDs permitidos por lista." };
    }
    for (const nodoId of cambio.nodosIds) {
      if (!disponibles.nodosIds.includes(nodoId)) {
        return { ok: false, motivo: `El nodo ${nodoId} no existe.` };
      }
    }
  }
  if (cambio.neuronasIds) {
    if (cambio.neuronasIds.length > 50) {
      return { ok: false, motivo: "Máximo 50 IDs permitidos por lista." };
    }
    for (const neuronaId of cambio.neuronasIds) {
      if (!disponibles.neuronasIds.includes(neuronaId)) {
        return { ok: false, motivo: `La neurona ${neuronaId} no existe.` };
      }
    }
  }
  if (cambio.capaTransmision !== undefined && cambio.capaTransmision !== null) {
    const capaValida = CAPAS.some((c) => c.id === cambio.capaTransmision);
    if (!capaValida) {
      return { ok: false, motivo: "Capa de transmisión desconocida." };
    }
  }
  const nodosUnicos = [...new Set((cambio.nodosIds ?? []).map((s) => s.trim()))].filter(Boolean);
  const neuronasUnicas = [...new Set((cambio.neuronasIds ?? []).map((s) => s.trim()))].filter(Boolean);
  const parche: ParcheAsignacion = {};
  if (nodosUnicos.length > 0) parche.nodosIds = nodosUnicos;
  if (neuronasUnicas.length > 0) parche.neuronasIds = neuronasUnicas;
  if (cambio.capaTransmision !== undefined && cambio.capaTransmision !== null) {
    parche.capaTransmision = cambio.capaTransmision;
  }
  return { ok: true, parche };
}

export function resumirAsignacion(piso: Piso): string {
  const { nodosIds, neuronasIds, capaTransmision } = piso.asignacion;
  if (nodosIds.length === 0 && neuronasIds.length === 0 && !capaTransmision) {
    return "Sin asignar";
  }
  const partes: string[] = [];
  if (nodosIds.length === 1) partes.push("1 nodo");
  else if (nodosIds.length > 1) partes.push(`${nodosIds.length} nodos`);
  if (neuronasIds.length === 1) partes.push("1 neurona");
  else if (neuronasIds.length > 1) partes.push(`${neuronasIds.length} neuronas`);
  const textoCapa = capaTransmision ? `capa ${capaTransmision}` : "";
  const separador = partes.length > 0 && textoCapa ? " · " : "";
  return partes.join(", ") + separador + textoCapa;
}

export function pisosSinAsignar(e: Edificio): string[] {
  return e.pisos
    .filter((p) => p.asignacion.nodosIds.length === 0 && p.asignacion.neuronasIds.length === 0 && !p.asignacion.capaTransmision)
    .map((p) => p.id);
}