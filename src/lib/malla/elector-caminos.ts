/**
 * elector-caminos — UN solo elector de caminos para el control y para todo lo demás (2026-12-01 · MAL1201A).
 * ═══════════════════════════════════════════════════════════════════════════════════════════════════════
 * Módulo PURO (sin red, sin DOM, sin `node:*`, sin reloj propio): lo importan el control remoto, los
 * archivos, las llamadas, el internet compartido y las apps en nodos. Contrato:
 * `architecture/autoenrutamiento-directo-primero.md`.
 *
 * Principio de Maggasukha: el vínculo directo entre aparatos cercanos va primero; el router es UN nodo
 * más. El elector mide a la vez TODOS los carriles de la pareja (latencia, caudal, pérdidas) y asigna
 * cada función a su mejor carril —entrada y órdenes al de MENOR latencia, vídeo/archivo/internet al de
 * MÁS caudal, fragmentado por varios carriles a la vez cuando uno no basta— con preferencia por lo
 * directo y el router solo cuando gana claramente o no hay otro. Reevalúa en marcha sin cortar la
 * sesión y deja un registro honesto de qué había, qué se midió y por qué ganó cada uno.
 */

import { ORDEN_LANAS, type Lana } from "./matriz-enlaces";
import { pesosPorCapacidad, planReparto } from "./eleccion-enlace";

/** Qué mide mejor un carril para una función: menos latencia o más caudal. */
export type CriterioCamino = "latencia" | "caudal";

/** Funciones que el elector reparte entre carriles (control, archivos, llamadas, internet, apps). */
export type FuncionCamino = "entrada" | "ordenes" | "video" | "archivo" | "voz" | "internet" | "apps";
export const FUNCIONES_CAMINO: readonly FuncionCamino[] = ["entrada", "ordenes", "video", "archivo", "voz", "internet", "apps"];

/** Si el carril es directo (sin router) o pasa por el router (un nodo más). */
export type ViaCamino = "directo" | "router" | "mixto";

/** Lo MEDIDO de un carril para la pareja. `null` = sin medir (no se inventa). */
export interface MetricasCarril {
  lana: Lana;
  latenciaMs: number | null;
  kbps: number | null;
  perdida?: number | null;
}

export const PERMANENCIA_MS = 6_000;
export const MEJORA_RTT_MS = 15;
export const MEJORA_RTT_FRACCION = 0.3;
export const MEJORA_CAUDAL_FRACCION = 0.5;
export const RTT_SIN_MEDIR_MS = 400;

/** ¿El carril es directo (sin router)? `lan-tcp` es el router (un nodo más); el resto, directos. */
export function esDirecto(lana: Lana): boolean {
  return lana !== "lan-tcp";
}

/** Criterio de cada función: entrada/órdenes/voz/apps por latencia; vídeo/archivo/internet por caudal. */
export function criterioDe(funcion: FuncionCamino): CriterioCamino {
  return funcion === "video" || funcion === "archivo" || funcion === "internet" ? "caudal" : "latencia";
}

/** Valor comparable de un carril (latencia: menor mejor; caudal: mayor mejor). Sin medir no se finge. */
export function valorCarril(m: MetricasCarril, criterio: CriterioCamino): number {
  if (criterio === "latencia") return typeof m.latenciaMs === "number" && Number.isFinite(m.latenciaMs) ? m.latenciaMs : RTT_SIN_MEDIR_MS;
  return typeof m.kbps === "number" && Number.isFinite(m.kbps) && m.kbps > 0 ? m.kbps : 0;
}

/** A qué función sirve cada carril y por qué (lo que se enseña y se registra). */
export interface AsignacionFuncion {
  funcion: FuncionCamino;
  /** Carriles que llevan la función, el mejor primero; vacío si no hay ninguno vivo. */
  lanas: Lana[];
  via: ViaCamino;
  /** ¿Va troceada por varios carriles a la vez? */
  fragmentado: boolean;
  /** Reparto por carril (peso) solo cuando `fragmentado`; si no, `{}`. */
  reparto: Record<string, number>;
  motivo: string;
  /** Desde cuándo (ms) el primer carril está en uso; para la histéresis al reevaluar. */
  desde?: number;
}

export interface CambioFuncion {
  funcion: FuncionCamino;
  de: Lana | null;
  a: Lana | null;
  causa: string;
}

/** Registro honesto de la sesión: qué había, qué se midió y por qué ganó cada función. */
export interface RegistroSesion {
  pareja: [string, string];
  anunciadas: Lana[];
  medidos: Array<{ lana: Lana; latenciaMs: number | null; kbps: number | null; perdida: number | null }>;
  asignaciones: AsignacionFuncion[];
  cambios: CambioFuncion[];
}

export interface PlanCaminos {
  asignaciones: AsignacionFuncion[];
  registro: RegistroSesion;
}

export interface OpcionesPlan {
  ahora?: number;
  pareja?: [string, string];
  /** Carriles que la pareja anunció (para el registro); por defecto, los de `metricas`. */
  anunciadas?: readonly Lana[];
  /** Carriles caídos ahora: se saltan sin cortar la sesión. */
  caidas?: ReadonlySet<Lana> | readonly Lana[];
  /** Plan anterior (para la histéresis y los cambios). */
  previo?: readonly AsignacionFuncion[];
  /** Caudal requerido (kbit/s) por función para decidir si hace falta fragmentar. */
  caudalRequerido?: Partial<Record<FuncionCamino, number>>;
}

const indiceLana = (l: Lana): number => {
  const i = ORDEN_LANAS.indexOf(l);
  return i < 0 ? ORDEN_LANAS.length : i;
};

/** Carriles vivos (no caídos) ORDENADOS por el criterio: el mejor primero. Puro y estable. */
export function ordenarCarriles(metricas: readonly MetricasCarril[], criterio: CriterioCamino, caidas?: ReadonlySet<Lana>): MetricasCarril[] {
  const vivos = metricas.filter((m) => !caidas?.has(m.lana));
  const signo = criterio === "latencia" ? 1 : -1;
  return [...vivos].sort((a, b) => {
    const d = signo * (valorCarril(a, criterio) - valorCarril(b, criterio));
    if (d !== 0 && Number.isFinite(d)) return d;
    return indiceLana(a.lana) - indiceLana(b.lana) || (a.lana < b.lana ? -1 : a.lana > b.lana ? 1 : 0);
  });
}

/** ¿El cambio de `actual` a `mejor` es CLARAMENTE mejor? El router necesita más margen (preferir directo). */
function cambioClaro(actual: MetricasCarril, mejor: MetricasCarril, criterio: CriterioCamino): boolean {
  const va = valorCarril(actual, criterio);
  const vb = valorCarril(mejor, criterio);
  if (criterio === "latencia") {
    const dif = va - vb;
    const base = dif >= MEJORA_RTT_MS && dif >= va * MEJORA_RTT_FRACCION;
    // Si el actual es directo y el mejor es router, el router solo gana con el DOBLE de margen.
    return esDirecto(actual.lana) && !esDirecto(mejor.lana) ? base && dif >= va * 0.5 : base;
  }
  const base = vb >= va * (1 + MEJORA_CAUDAL_FRACCION);
  return esDirecto(actual.lana) && !esDirecto(mejor.lana) ? base && vb >= va * 2 : base;
}

export interface EleccionCarril {
  lana: Lana | null;
  cambia: boolean;
  causa: "inicial" | "mejor-latencia" | "mas-caudal" | "router-gana-claro" | "directo-preferido" | "anterior-caido" | "sigue" | "sin-carriles";
}

/** El carril en uso y desde cuándo (ms), para la histéresis. */
export interface PrevioCarril {
  lana: Lana;
  desde: number;
}

/** El mejor carril para un criterio, con histéresis: no se deja el actual por uno que no sea CLARAMENTE mejor. Puro. */
export function elegirCarril(
  metricas: readonly MetricasCarril[],
  criterio: CriterioCamino,
  previo: PrevioCarril | null,
  ahora = 0,
  caidas?: ReadonlySet<Lana>,
  permanenciaMs = PERMANENCIA_MS,
): EleccionCarril {
  const orden = ordenarCarriles(metricas, criterio, caidas);
  if (!orden.length) return { lana: null, cambia: previo !== null, causa: "sin-carriles" };
  const mejor = orden[0];
  const actual = previo ? orden.find((m) => m.lana === previo.lana) : undefined;
  if (!previo || !actual) {
    return { lana: mejor.lana, cambia: true, causa: previo ? "anterior-caido" : "inicial" };
  }
  if (mejor.lana === actual.lana) return { lana: actual.lana, cambia: false, causa: "sigue" };
  // El actual sigue vivo: solo se deja por uno CLARAMENTE mejor y pasado el tiempo de permanencia.
  if (ahora - previo.desde < permanenciaMs) return { lana: actual.lana, cambia: false, causa: "sigue" };
  if (!cambioClaro(actual, mejor, criterio)) return { lana: actual.lana, cambia: false, causa: "sigue" };
  let causa: EleccionCarril["causa"] = criterio === "latencia" ? "mejor-latencia" : "mas-caudal";
  if (!esDirecto(actual.lana) && esDirecto(mejor.lana)) causa = "directo-preferido";
  else if (esDirecto(actual.lana) && !esDirecto(mejor.lana)) causa = "router-gana-claro";
  return { lana: mejor.lana, cambia: true, causa };
}

/** Caudal requerido por defecto (kbit/s) para decidir si una función necesita fragmentar. */
export const CAUDAL_REQUERIDO_DEFECTO: Partial<Record<FuncionCamino, number>> = { video: 8_000, archivo: 20_000, internet: 10_000 };

function viaDe(lanas: readonly Lana[]): ViaCamino {
  if (!lanas.length) return "directo";
  const directos = lanas.filter(esDirecto).length;
  return directos === lanas.length ? "directo" : directos === 0 ? "router" : "mixto";
}

/** Frase honesta de por qué un carril gana para su criterio. */
export function fraseCarril(m: MetricasCarril | undefined, criterio: CriterioCamino): string {
  if (!m) return "sin carril";
  if (criterio === "latencia") return typeof m.latenciaMs === "number" ? `menor latencia medida (${Math.round(m.latenciaMs)} ms)` : "menor latencia (sin medir, primero por orden)";
  return typeof m.kbps === "number" && m.kbps > 0 ? `mayor caudal (${Math.round(m.kbps)} kbit/s)` : "mayor caudal (sin medir)";
}

function planificarFuncion(
  funcion: FuncionCamino,
  metricas: readonly MetricasCarril[],
  opciones: OpcionesPlan & { ahora: number },
  caidas: ReadonlySet<Lana>,
): { a: AsignacionFuncion; causa: string } {
  const criterio = criterioDe(funcion);
  const previoA = opciones.previo?.find((x) => x.funcion === funcion);
  const previo: PrevioCarril | null = previoA?.lanas[0] ? { lana: previoA.lanas[0], desde: previoA.desde ?? opciones.ahora } : null;
  const eleccion = elegirCarril(metricas, criterio, previo, opciones.ahora, caidas);
  const vivos = ordenarCarriles(metricas, criterio, caidas);
  const requerido = opciones.caudalRequerido?.[funcion] ?? CAUDAL_REQUERIDO_DEFECTO[funcion];
  let lanas: Lana[] = eleccion.lana ? [eleccion.lana] : [];
  let fragmentado = false;
  let reparto: Record<string, number> = {};
  let motivo = eleccion.lana ? fraseCarril(vivos.find((m) => m.lana === eleccion.lana), criterio) : "sin carril disponible";
  if (criterio === "caudal" && requerido && eleccion.lana) {
    const mejor = vivos.find((m) => m.lana === eleccion.lana);
    const directos = vivos.filter((m) => esDirecto(m.lana));
    if (mejor && (mejor.kbps ?? 0) < requerido && directos.length >= 2) {
      const elegidos: MetricasCarril[] = [];
      let suma = 0;
      for (const d of directos) {
        if (suma >= requerido) break;
        elegidos.push(d);
        suma += d.kbps ?? 0;
      }
      if (elegidos.length >= 2) {
        lanas = elegidos.map((d) => d.lana);
        fragmentado = true;
        reparto = Object.fromEntries(pesosPorCapacidad(elegidos.map((d) => ({ id: d.lana, capacidadKbps: d.kbps }))).map((p) => [p.id, p.peso]));
        motivo = `fragmentado en ${lanas.length} carriles directos (${Math.round(suma)} kbit/s)`;
      }
    }
  }
  const desde = eleccion.cambia || !previo ? opciones.ahora : previo.desde;
  const a: AsignacionFuncion = { funcion, lanas, via: viaDe(lanas), fragmentado, reparto, motivo, desde };
  return { a, causa: eleccion.causa };
}

/**
 * planificar — reparte TODAS las funciones entre los carriles vivos de la pareja y deja su registro
 * honesto. Con `previo` (reevaluación) respeta la histéresis y anota los cambios. Puro y determinista.
 */
export function planificar(metricas: readonly MetricasCarril[], opciones: OpcionesPlan = {}): PlanCaminos {
  const caidas = new Set<Lana>(opciones.caidas ?? []);
  const ahora = opciones.ahora ?? 0;
  const base = { ...opciones, ahora };
  const paso = FUNCIONES_CAMINO.map((f) => planificarFuncion(f, metricas, base, caidas));
  const asignaciones = paso.map((p) => p.a);
  const cambios: CambioFuncion[] = [];
  if (opciones.previo) {
    for (const p of paso) {
      const anterior = opciones.previo.find((x) => x.funcion === p.a.funcion);
      const de = anterior?.lanas[0] ?? null;
      const a = p.a.lanas[0] ?? null;
      if (de !== a) cambios.push({ funcion: p.a.funcion, de, a, causa: p.causa });
    }
  }
  const anunciadas = [...new Set(opciones.anunciadas ?? metricas.map((m) => m.lana))].sort((x, y) => indiceLana(x) - indiceLana(y));
  const medidos = metricas.map((m) => ({ lana: m.lana, latenciaMs: m.latenciaMs, kbps: m.kbps, perdida: m.perdida ?? null }));
  const pareja: [string, string] = opciones.pareja ?? ["a", "b"];
  return { asignaciones, registro: { pareja, anunciadas, medidos, asignaciones, cambios } };
}

/** reevaluar — vuelve a medir y a asignar sobre el plan previo, sin cortar la sesión (siempre devuelve plan). */
export function reevaluar(previo: PlanCaminos, metricas: readonly MetricasCarril[], opciones: OpcionesPlan = {}): PlanCaminos {
  return planificar(metricas, {
    ahora: opciones.ahora,
    pareja: opciones.pareja ?? previo.registro.pareja,
    anunciadas: opciones.anunciadas ?? previo.registro.anunciadas,
    caidas: opciones.caidas,
    previo: opciones.previo ?? previo.asignaciones,
    caudalRequerido: opciones.caudalRequerido,
  });
}

/** Reparte `bytes` en trozos de `tamTrozo` entre los carriles de un reparto (para el que transmite). Puro. */
export function repartirEnCarriles(
  bytes: number,
  tamTrozo: number,
  reparto: Readonly<Record<string, number>>,
): { trozos: number; porCarril: Record<string, number> } {
  const enlaces = Object.entries(reparto).map(([id, peso]) => ({ id, capacidadKbps: peso }));
  const r = planReparto(bytes, tamTrozo, enlaces);
  return { trozos: r.trozos, porCarril: r.porEnlace };
}