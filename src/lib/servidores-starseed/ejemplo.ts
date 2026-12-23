/** Datos inventados del simulador. La pantalla los rotula siempre como ejemplo; no salen de ninguna cuenta. */
import type { Lote } from "./cartera";

const DIA = 86_400_000;
const enDias = (ahora: number, d: number) => new Date(ahora + d * DIA).toISOString();

export const lotesEjemplo = (ahora: number): Lote[] => [
  { id: "a", origen: "regalo", restante: 180, caduca: enDias(ahora, 8) },
  { id: "b", origen: "ganada", restante: 95, caduca: enDias(ahora, 240) },
  { id: "c", origen: "plan", restante: 1200, caduca: enDias(ahora, 45) },
  { id: "d", origen: "comprada", restante: 500, caduca: null },
];

export interface GastoEjemplo { que: string; plano: "primer" | "segundo"; semillas: number }
export const gastosEjemplo: readonly GastoEjemplo[] = [
  { que: "Escena 3D con refuerzo", plano: "primer", semillas: 59 },
  { que: "Agente de investigación", plano: "segundo", semillas: 22 },
  { que: "Copia nocturna del cerebro", plano: "segundo", semillas: 6 },
  { que: "Preguntas a un modelo grande", plano: "primer", semillas: 3 },
];
