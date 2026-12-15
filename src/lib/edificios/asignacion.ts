/**
 * asignacion — Lógica pura para asignar pisos a nodos y capas de transmisión (EDI1214B).
 * Módulo PURO: sin `node:*`, sin red, sin React.
 */

import type { Piso, Edificio, CapaTransmision, ParchePiso } from "./tipos";

export const CAPAS: {
  id: CapaTransmision;
  nombre: string;
  explicacion: string;
}[] = [
  { id: "organos", nombre: "organos", explicacion: "Sistema orgánico corporal" },
  { id: "neuronas", nombre: "neuronas", explicacion: "Unidades de procesamiento nervioso" },
  { id: "nodos", nombre: "nodos", explicacion: "Puntos de conexión y anclaje" },
  { id: "agentes", nombre: "agentes", explicacion: "Entidades autónomas con propósito" },
  { id: "procesos", nombre: "procesos", explicacion: "Secuencias activas de ejecución" },
  { id: "senales", nombre: "señales", explicacion: "Mensajes e información transmitida" },
];

export function asignar(
  piso: Piso,
  cambio: {
    nodosIds?: string[];
    neuronasIds?: string[];
    capaTransmision?: CapaTransmision | null;
  },
  disponibles: { nodosIds: string[]; neuronasIds: string[] }
): { ok: true; parche: ParchePiso } | { ok: false; motivo: string } {
  const { nodosIds: entradaNodos, neuronasIds: entradaNeuronas, capaTransmision: entradaCapa } = cambio;

  if (entradaNodos) {
    const nodosUnicos = [...new Set(entradaNodos.map((id) => id.trim()).filter((id) => id))];
    for (const id of nodosUnicos) {
      if (!disponibles.nodosIds.includes(id)) {
        return { ok: false, motivo: `El nodo ${id} no existe.` };
      }
    }
    if (nodosUnicos.length > 50) {
      return { ok: false, motivo: "Máximo 50 nodos por asignación." };
    }
  }

  if (entradaNeuronas) {
    const neuronasUnicas = [...new Set(entradaNeuronas.map((id) => id.trim()).filter((id) => id))];
    for (const id of neuronasUnicas) {
      if (!disponibles.neuronasIds.includes(id)) {
        return { ok: false, motivo: `La neurona ${id} no existe.` };
      }
    }
    if (neuronasUnicas.length > 50) {
      return { ok: false, motivo: "Máximo 50 neuronas por asignación." };
    }
  }

  if (entradaCapa !== undefined) {
    if (entradaCapa === null) {
      /* permitir null */
    } else {
      const capaValida = CAPAS.find((c) => c.id === entradaCapa);
      if (!capaValida) {
        return { ok: false, motivo: "Capa de transmisión desconocida." };
      }
    }
  }

  const nuevosNodos = entradaNodos
    ? [...new Set(entradaNodos.map((id) => id.trim()).filter((id) => id))]
    : [];

  const nuevasNeuronas = entradaNeuronas
    ? [...new Set(entradaNeuronas.map((id) => id.trim()).filter((id) => id))]
    : [];

  const nuevaCapa = entradaCapa !== undefined ? entradaCapa : piso.asignacion.capaTransmision;

  const parche: ParchePiso = {
    asignacion: {
      nodosIds: nuevosNodos,
      neuronasIds: nuevasNeuronas,
      capaTransmision: nuevaCapa as any,
    },
  };

  return { ok: true, parche };
}

export function resumirAsignacion(piso: Piso): string {
  const { nodosIds, neuronasIds, capaTransmision } = piso.asignacion;

  const nodosCount = nodosIds.filter((id) => id.trim()).length;
  const neuronasCount = neuronasIds.filter((id) => id.trim()).length;

  if (nodosCount === 0 && neuronasCount === 0) {
    return "Sin asignar";
  }

  const nodosTexto = nodosCount === 1 ? "1 nodo" : `${nodosCount} nodos`;
  const neuronasTexto = neuronasCount === 1 ? "1 neurona" : `${neuronasCount} neuronas`;

  return `${nodosTexto}, ${neuronasTexto} · capa ${capaTransmision}`;
}

export function pisosSinAsignar(e: Edificio): string[] {
  return e.pisos
    .filter(
      (p) =>
        p.asignacion.nodosIds.length === 0 &&
        p.asignacion.neuronasIds.length === 0 &&
        p.asignacion.capaTransmision === "organos"
    )
    .map((p) => p.id);
}