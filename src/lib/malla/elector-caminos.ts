/**
 * elector-caminos — UN elector de caminos para el control y para todo lo demás (2026-12-01 · MAL1201A).
 * ═══════════════════════════════════════════════════════════════════════════════════════════════════
 * Módulo PURO (sin red, sin DOM, sin `node:*`, sin `any`). Contrato: `architecture/autoenrutamiento-directo-primero.md`.
 *
 * Principio de Maggasukha: el vínculo DIRECTO entre aparatos cercanos es lo principal; el router es UN nodo más.
 * El elector mide A LA VEZ todos los carriles de la pareja (latencia, caudal, pérdidas) y asigna cada función a su
 * mejor carril — entrada y órdenes al de MENOR latencia, vídeo al de MÁS caudal, y lo pesado FRACCIONADO por varios
 * carriles a la vez cuando uno no basta (`planReparto` de `eleccion-enlace.ts`) —, con preferencia por lo DIRECTO
 * cuando los aparatos están cerca y el router SOLO cuando gana claramente o no hay otro. Reevalúa en marcha y cambia
 * sin cortar la sesión (histéresis). Cada fragmento va cifrado de extremo a extremo (canal-sellado / sesion-cifrada).
 *
 * Reutiliza `Lana`/`ORDEN_LANAS` de `matriz-enlaces.ts` y `planReparto`/`pesosPorCapacidad` de `eleccion-enlace.ts`.
 * No enciende antenas ni acepta permisos: solo ordena lo que YA está medido. Nunca lanza.
 */

import { ORDEN_LANAS, type Lana } from "./matriz-enlaces";
import { planReparto } from "./eleccion-enlace";

/* ══════════════════════════ Tipos ══════════════════════════ */

/** Lo que se manda por la malla. Se extiende a archivos, llamadas, internet compartido y apps en nodos. */
export type FuncionMalla = "entrada" | "ordenes" | "video" | "telemetria" | "archivo" | "internet" | "app";

/** Un carril de la pareja con lo MEDIDO (null = sin medir; nunca se inventa). */
export interface CarrilMedido {
  lana: Lana;
  /** Abierto y llega al otro aparato ahora mismo. */
  activo: boolean;
  /** Cae hace poco: se relega un rato (no se descarta del todo). */
  caido?: boolean;
  /** Ida y vuelta medida (ms). */
  rttMs: number | null;
  /** Caudal medido (kbit/s). */
  kbps: number | null;
  /** Pérdida medida (0..1). */
  perdida: number | null;
}

/** A qué se da prioridad al elegir el carril de una función. */
export type Metrica = "latencia" | "caudal";

/** Un carril elegido para una función, con el motivo honesto. */
export interface CarrilAsignado {
  lana: Lana;
  metrica: Metrica;
  motivo: string;
  /** Desde cuándo está en uso este carril (ms epoch); lo pone el elector. */
  desde?: number;
}

/** El plan completo: qué carril lleva cada función y el reparto de lo que se fragmenta. */
export interface PlanCaminos {
  asignacion: Partial<Record<FuncionMalla, CarrilAsignado>>;
  /** Funciones que no caben en un solo carril: trozos por carril (suma exacta). */
  reparto: Array<{ funcion: FuncionMalla; trozos: number; porCarril: Partial<Record<Lana, number>> }>;
  /** Carriles que se midieron (activos o caídos) y por qué se descartó cada uno. */
  descartados: Array<{ lana: Lana; motivo: string }>;
  /** Cambió respecto al plan previo (hay que registrar `autoenrutado cambio`). */
  cambia: boolean;
}

export interface OpcionesElector {
  ahora: number;
  /** Plan previo (para la histéresis y para saber si cambió). */
  previo?: PlanCaminos | null;
  /** Bytes de la función «archivo» (para decidir si un carril basta). */
  bytesArchivo?: number;
  /** Tamaño de trozo del reparto (por defecto 32 KiB, como el planificador de vías). */
  tamTrozo?: number;
  /** Caudal mínimo para vídeo (kbit/s). */
  videoMinKbps?: number;
}

/* ══════════════════════════ Constantes de la regla ══════════════════════════ */

/** Un carril no se deja por otro antes de tanto tiempo (salvo que falle). */
export const PERMANENCIA_MS = 6_000;
/** Para dejar el carril en uso por otro de latencia mejor: al menos esta fracción y estos ms. */
export const MEJORA_RTT_FRACCION = 0.3;
export const MEJORA_RTT_MS = 15;
/** Para dejar el carril en uso por otro de más caudal: al menos esta fracción más. */
export const MEJORA_CAUDAL_FRACCION = 0.5;
/** Caudal por defecto del vídeo (kbit/s) si no se dice. */
export const VIDEO_MIN_KBPS = 1_500;
/** Trozo por defecto del reparto (bytes), igual que el planificador de vías. */
export const TROZO_REPARTO_BYTES = 32 * 1024;
/** Un carril sin latencia medida cuenta como esto al ordenar (peor que uno medido razonable). */
export const RTT_SIN_MEDIR_MS = 400;

const SIN_MEDIR = Number.POSITIVE_INFINITY;

/** Valor de ordenación de la latencia (ms). Sin medir = lo peor. Puro. */
export function latenciaOrden(c: CarrilMedido): number {
  return typeof c.rttMs === "number" && Number.isFinite(c.rttMs) ? c.rttMs : RTT_SIN_MEDIR_MS;
}

/** Valor de ordenación del caudal (kbit/s). Sin medir = 0. Puro. */
export function caudalOrden(c: CarrilMedido): number {
  return typeof c.kbps === "number" && Number.isFinite(c.kbps) && c.kbps > 0 ? c.kbps : 0;
}

/** ¿El carril está vivo ahora (activo y no caído)? Puro. */
export function carrilVivo(c: CarrilMedido): boolean {
  return c.activo && !c.caido;
}

/** El router es el carril `lan-tcp`: el único que pasa por el router de casa. Puro. */
export function esRouter(c: CarrilMedido): boolean {
  return c.lana === "lan-tcp";
}

function porLatencia(a: CarrilMedido, b: CarrilMedido): number {
  return latenciaOrden(a) - latenciaOrden(b) || caudalOrden(b) - caudalOrden(a) || (a.lana < b.lana ? -1 : a.lana > b.lana ? 1 : 0);
}
function porCaudal(a: CarrilMedido, b: CarrilMedido): number {
  return caudalOrden(b) - caudalOrden(a) || latenciaOrden(a) - latenciaOrden(b) || (a.lana < b.lana ? -1 : a.lana > b.lana ? 1 : 0);
}

/** El mejor carril vivo por una métrica, con preferencia por lo directo y desempate por el orden de la matriz. Puro. */
export function mejorCarril(carriles: readonly CarrilMedido[], metrica: Metrica): CarrilMedido | null {
  const vivos = carriles.filter(carrilVivo);
  if (!vivos.length) return null;
  const directos = vivos.filter((c) => !esRouter(c));
  const pool = directos.length ? directos : vivos;
  const orden = [...pool].sort(metrica === "latencia" ? porLatencia : porCaudal);
  return orden[0] ?? null;
}

/** ¿El retador es CLARAMENTE mejor que el actual para esa métrica? (histéresis). Puro. */
export function claramenteMejor(actual: CarrilMedido, retador: CarrilMedido, metrica: Metrica): boolean {
  if (metrica === "latencia") {
    const da = latenciaOrden(actual);
    const dr = latenciaOrden(retador);
    const dif = da - dr;
    return dif >= MEJORA_RTT_MS && dif >= da * MEJORA_RTT_FRACCION && (retador.rttMs !== null || actual.rttMs === null);
  }
  const ca = caudalOrden(actual);
  return caudalOrden(retador) >= ca * (1 + MEJORA_CAUDAL_FRACCION) && caudalOrden(retador) > 0;
}

function frase(lana: Lana, metrica: Metrica, viaRouter: boolean): string {
  const nombre = lana === "lan-tcp" ? "red local (router)" : lana;
  return metrica === "latencia" ? `${nombre}: menor latencia${viaRouter ? " (el router ganó claramente)" : ""}` : `${nombre}: mayor caudal`;
}

function asignarFuncion(
  carril: CarrilMedido,
  metrica: Metrica,
  previo: CarrilAsignado | undefined,
  actualVivo: boolean,
  permanenciaCumplida: boolean,
  medPrevio: CarrilMedido | null,
): CarrilAsignado {
  const motivo = frase(carril.lana, metrica, esRouter(carril));
  if (!previo) return { lana: carril.lana, metrica, motivo };
  if (previo.lana === carril.lana) return previo;
  // El carril previo sigue vivo: solo se deja por uno CLARAMENTE mejor y pasada la permanencia.
  if (actualVivo && medPrevio) {
    if (!permanenciaCumplida) return previo;
    if (!claramenteMejor(medPrevio, carril, metrica)) return previo;
  }
  return { lana: carril.lana, metrica, motivo: `${motivo} · releva a ${previo.lana}` };
}
/* ══════════════════════════ El elector ══════════════════════════ */

const FUNCIONES: FuncionMalla[] = ["entrada", "ordenes", "video", "telemetria", "archivo", "internet", "app"];

function metricaDe(funcion: FuncionMalla): Metrica {
  return funcion === "video" ? "caudal" : "latencia";
}

/** Reparto de `bytes` entre los carriles vivos NO router (o todos si no hay directos), por capacidad. Puro. */
export function repartir(carriles: readonly CarrilMedido[], bytes: number, tamTrozo: number): Partial<Record<Lana, number>> {
  const vivos = carriles.filter(carrilVivo);
  const directos = vivos.filter((c) => !esRouter(c));
  const pool = directos.length ? directos : vivos;
  if (!pool.length || bytes <= 0) return {};
  const r = planReparto(bytes, tamTrozo, pool.map((c) => ({ id: c.lana, capacidadKbps: c.kbps })));
  const out: Partial<Record<Lana, number>> = {};
  for (const c of pool) out[c.lana] = r.porEnlace[c.lana] ?? 0;
  return out;
}

function descartar(carriles: readonly CarrilMedido[]): Array<{ lana: Lana; motivo: string }> {
  const out: Array<{ lana: Lana; motivo: string }> = [];
  for (const c of carriles) {
    if (!c.activo) out.push({ lana: c.lana, motivo: "no está activo ahora" });
    else if (c.caido) out.push({ lana: c.lana, motivo: "cayó hace poco; se relega y se reintenta" });
  }
  return out;
}

function mismoPlan(a: PlanCaminos, b: PlanCaminos): boolean {
  const fa = FUNCIONES.map((f) => `${f}:${a.asignacion[f]?.lana ?? "-"}`).join("|");
  const fb = FUNCIONES.map((f) => `${f}:${b.asignacion[f]?.lana ?? "-"}`).join("|");
  const ra = a.reparto.map((r) => `${r.funcion}:${r.trozos}`).join("|");
  const rb = b.reparto.map((r) => `${r.funcion}:${r.trozos}`).join("|");
  return fa === fb && ra === rb;
}

/**
 * electorDirectoPrimero — el plan de caminos de la pareja. Puro y determinista: con los mismos carriles
 * medidos, cualquier neurona calcula el mismo plan. Asigna cada función a su mejor carril (directo primero;
 * router solo si gana claramente o no hay otro), fragmenta lo pesado por varios carriles y deja el motivo
 * honesto de cada elección y de cada descarte.
 */
export function electorDirectoPrimero(carriles: readonly CarrilMedido[], opciones: OpcionesElector): PlanCaminos {
  const previo = opciones.previo ?? null;
  const asignacion: PlanCaminos["asignacion"] = {};
  for (const funcion of FUNCIONES) {
    const metrica = metricaDe(funcion);
    const mejor = mejorCarril(carriles, metrica);
    if (!mejor) continue;
    const prev = previo?.asignacion[funcion];
    const actual = prev ? carriles.find((c) => c.lana === prev.lana) ?? null : null;
    const actualVivo = !!actual && carrilVivo(actual);
    const permanencia = !!prev?.desde && opciones.ahora - prev.desde >= PERMANENCIA_MS;
    const asignado = asignarFuncion(mejor, metrica, prev, actualVivo, permanencia, actual);
    // El `desde` solo cambia cuando cambia de carril; si sigue, conserva la marca del previo.
    asignado.desde = prev && prev.lana === asignado.lana ? prev.desde ?? opciones.ahora : opciones.ahora;
    asignacion[funcion] = asignado;
  }
  const tamTrozo = opciones.tamTrozo ?? TROZO_REPARTO_BYTES;
  const reparto: PlanCaminos["reparto"] = [];
  if (opciones.bytesArchivo && opciones.bytesArchivo > 0) {
    const porCarril = repartir(carriles, opciones.bytesArchivo, tamTrozo);
    const trozos = Object.values(porCarril).reduce((s, n) => s + (n ?? 0), 0);
    if (trozos > 0) reparto.push({ funcion: "archivo", trozos, porCarril });
  }
  const plan: PlanCaminos = { asignacion, reparto, descartados: descartar(carriles), cambia: false };
  plan.cambia = !previo || !mismoPlan(plan, previo);
  return plan;
}

/** Alias explícito: el plan autoenrutado es el mismo que el directo-primero. */
export function planAutoenrutado(carriles: readonly CarrilMedido[], opciones: OpcionesElector): PlanCaminos {
  return electorDirectoPrimero(carriles, opciones);
}

/** `autoenrutado entrada=… ordenes=… video=… archivo=trozos…` (mismo estilo clave=valor que `control-*`). Puro. */
export function lineaRegistroAutoenrutado(p: PlanCaminos): string {
  const f = (x: FuncionMalla): string => p.asignacion[x]?.lana ?? "sin-camino";
  const rep = p.reparto[0];
  const reparto = rep ? ` archivo=${rep.trozos}[${Object.entries(rep.porCarril).map(([k, v]) => `${k}:${v}`).join(",")}]` : "";
  return `autoenrutado entrada=${f("entrada")} ordenes=${f("ordenes")} video=${f("video")} telemetria=${f("telemetria")}${reparto} cambia=${p.cambia ? "si" : "no"}`;
}
