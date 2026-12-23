/**
 * Reglas de la cartera de Semillas para el simulador (contrato §4). Quien manda es la base de datos: estas funciones
 * repiten sus reglas para poder enseñarlas con datos de ejemplo; nunca deciden un gasto real.
 */
import { redondear } from "./tarifas";

export type Origen = "regalo" | "ganada" | "plan" | "comprada";
export const NOMBRE_ORIGEN: Record<Origen, string> = { regalo: "De regalo", ganada: "Ganadas", plan: "De tu plan", comprada: "Compradas" };

export interface Lote { id: string; origen: Origen; restante: number; /** ISO; null = no caduca. */ caduca: string | null }

export const vigente = (l: Lote, ahora: number): boolean => l.restante > 0 && (l.caduca === null || Date.parse(l.caduca) > ahora);
export const saldo = (lotes: readonly Lote[], ahora: number): number =>
  redondear(lotes.reduce((s, l) => s + (vigente(l, ahora) ? l.restante : 0), 0));

/** Primero lo que antes caduca; lo que no caduca (las compradas), al final. */
export function ordenDeGasto(lotes: readonly Lote[], ahora: number): Lote[] {
  const fin = (l: Lote) => (l.caduca === null ? Infinity : Date.parse(l.caduca));
  return lotes.filter((l) => vigente(l, ahora)).sort((a, b) => (fin(a) === fin(b) ? a.id.localeCompare(b.id) : fin(a) - fin(b)));
}

/** Reparte un gasto entre lotes. null = no alcanza, y entonces no se toca nada. */
export function repartir(lotes: readonly Lote[], cantidad: number, ahora: number): { id: string; cantidad: number }[] | null {
  if (!(cantidad > 0) || saldo(lotes, ahora) < cantidad) return null;
  let falta = redondear(cantidad);
  const partes: { id: string; cantidad: number }[] = [];
  for (const l of ordenDeGasto(lotes, ahora)) {
    if (falta <= 0) break;
    const toma = Math.min(l.restante, falta);
    partes.push({ id: l.id, cantidad: redondear(toma) });
    falta = redondear(falta - toma);
  }
  return partes;
}

export type Paso = "nada" | "aviso" | "notificacion" | "pausa-segundo-plano" | "guardar-y-suspender";
export const PASOS: readonly { desde: number; paso: Paso; que: string }[] = [
  { desde: 50, paso: "aviso", que: "Aviso discreto" },
  { desde: 75, paso: "notificacion", que: "Notificación con los tres mayores consumos" },
  { desde: 90, paso: "pausa-segundo-plano", que: "Se pausa el segundo plano que no es esencial" },
  { desde: 100, paso: "guardar-y-suspender", que: "Se guarda el estado y se suspende" },
];

/** Qué toca hacer con `gastado` de un `limite`. Un límite de 0 significa «no gastar nada». */
export function pasoDelLimite(gastado: number, limite: number): Paso {
  if (!(limite > 0)) return "guardar-y-suspender";
  const pct = (gastado / limite) * 100;
  return [...PASOS].reverse().find((p) => pct >= p.desde)?.paso ?? "nada";
}

/** De varios límites (cuenta, grupo, agente…) manda el que menos deja gastar. */
export function loQueQueda(limites: readonly { limite: number; gastado: number }[]): number {
  return limites.length ? redondear(Math.max(0, Math.min(...limites.map((l) => l.limite - l.gastado)))) : 0;
}

/** Días que dura el saldo al ritmo actual; null si no se está gastando. */
export const diasRestantes = (saldoActual: number, gastoPorDia: number): number | null =>
  gastoPorDia > 0 ? Math.floor(saldoActual / gastoPorDia) : null;
