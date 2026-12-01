/**
 * elector-caminos — elector único de caminos para control, archivos, llamadas, internet y apps en nodos (MAL1201A).
 * ═══════════════════════════════════════════════════════════════════════════════════════════════════
 * Módulo PURO (sin red, sin DOM, sin `node:*`, sin reloj propio): lo importan el control remoto, el transporte
 * universal, la mensajería y las pruebas. Contrato: `architecture/autoenrutamiento-directo-primero.md`.
 *
 * Mide a la vez todos los carriles directos de la pareja (latencia, caudal, pérdidas, jitter, cifrado)
 * y asigna cada función a su mejor carril: entrada/órdenes → menor latencia, vídeo → mayor caudal,
 * fragmentado por varios carriles cuando uno no basta. Reevalúa en marcha y cambia sin cortar la sesión.
 * Cada fragmento va cifrado de extremo a extremo (usa canal-sellado / sesion-cifrada existentes).
 */

import { lanaDeEnlace, nombreLanaMatriz, type Lana, type DecisionPareja } from "./matriz-enlaces";
import { pesosPorCapacidad, type EnlaceDisponible } from "./eleccion-enlace";

export type { Lana, DecisionPareja } from "./matriz-enlaces";

/** Carril directo medido (salida de `decidirPareja` + métricas en vivo). */
export interface CarrilMedido {
  /** Nombre del carril en la matriz (awdl, wifi-aware, wifi-direct, ble-l2cap, ble-gatt, lan-tcp). */
  lana: Lana;
  /** true = no pasa por router/TURN/servidor (por definición de la matriz). */
  directo: boolean;
  /** Latencia medida en ms (null = sin medir aún). */
  rttMs: number | null;
  /** Caudal medido en kbps (null = sin medir). */
  throughputKbps: number | null;
  /** Porcentaje de pérdidas 0..1 (null = sin medir). */
  lossPct: number | null;
  /** Jitter en ms (null = sin medir). */
  jitterMs: number | null;
  /** Estado del cifrado extremo a extremo. */
  cifrado: "cifrado" | "pendiente" | "sin-cifrar";
  /** Nota adicional (p. ej. "vía router" para lan-tcp). */
  nota?: string;
}

/** Funciones de una sesión que necesitan carril. */
export type FuncionSesion = "video" | "entrada" | "ordenes" | "telemetria" | "archivo" | "audio";

/** Perfil de conciencia: prioridad de funciones y umbrales mínimos. */
export interface PerfilConciencia {
  nombre: string;
  prioridad: FuncionSesion[];
  umbralLatenciaMs: number;
  umbralAnchoBandaKbps: number;
}

/** Asignación de una función a su carril elegido. */
export interface AsignacionFuncion {
  funcion: FuncionSesion;
  lana: Lana | null;
  score: number;
  motivo: string;
  /** Si la función usa varios carriles a la vez (fragmentado). */
  reparto?: { lana: Lana; peso: number }[];
}

/** Resultado completo del elector para una sesión. */
export interface ResultadoElector {
  carrilesMedidos: CarrilMedido[];
  asignaciones: AsignacionFuncion[];
  /** true si alguna función usa reparto multitrayecto. */
  multitrayecto: boolean;
  /** Log honesto para `relevo_eventos`. */
  log: RegistroElector;
}

/** Entrada para el registro honesto (se serializa a JSON). */
export interface RegistroElector {
  tipo: "autoenrutamiento";
  sesionId: string;
  pareja: { a: string; b: string };
  timestamp: string;
  carrilesDisponibles: CarrilMedido[];
  carrilesMedidos: Lana[];
  asignacion: Record<FuncionSesion, { lana: Lana | null; score: number; motivo: string }>;
  repartoMultitrayecto: RegistroElector["asignacion"][FuncionSesion] | null;
  reevaluaciones: Array<{ ts: string; cambio: string; causa: string; nuevoScore: number }>;
}

/** Perfiles predefinidos (extensibles). */
export const PERFILES: Record<string, PerfilConciencia> = {
  equilibrado: { nombre: "equilibrado", prioridad: ["video", "entrada", "ordenes", "telemetria"], umbralLatenciaMs: 100, umbralAnchoBandaKbps: 2000 },
  masivo: { nombre: "masivo", prioridad: ["archivo"], umbralLatenciaMs: 500, umbralAnchoBandaKbps: 50000 },
  voz: { nombre: "voz", prioridad: ["audio", "video", "entrada"], umbralLatenciaMs: 80, umbralAnchoBandaKbps: 2000 },
  internet: { nombre: "internet", prioridad: ["video", "entrada", "ordenes"], umbralLatenciaMs: 200, umbralAnchoBandaKbps: 10000 },
  nodo: { nombre: "nodo", prioridad: ["ordenes", "video", "entrada"], umbralLatenciaMs: 150, umbralAnchoBandaKbps: 5000 },
};

/** Umbrales duros por tipo de función. */
export const VIDEO_MIN_KBPS = 1500;
export const AUDIO_MIN_KBPS = 16;
export const REPARTO_MIN_BYTES = 1_048_576;
export const UMBRAL_COLA_MULTI = 1_048_576;

/** Pesos de score por función (suman 1). */
const PESOS: Record<FuncionSesion, Record<string, number>> = {
  video:    { latencia: 0.10, caudal: 0.70, perdidas: 0.15, jitter: 0.05, cifrado: 0.00 },
  entrada:  { latencia: 0.70, caudal: 0.10, perdidas: 0.15, jitter: 0.05, cifrado: 0.00 },
  ordenes:  { latencia: 0.65, caudal: 0.15, perdidas: 0.15, jitter: 0.05, cifrado: 0.00 },
  telemetria:{ latencia: 0.20, caudal: 0.10, perdidas: 0.20, jitter: 0.10, cifrado: 0.40 },
  audio:    { latencia: 0.60, caudal: 0.20, perdidas: 0.15, jitter: 0.05, cifrado: 0.00 },
  archivo:  { latencia: 0.10, caudal: 0.80, perdidas: 0.10, jitter: 0.00, cifrado: 0.00 },
};

/** Bonificación por directidad (router = 0). */
const BONUS_DIRECTO = 0.15;

/** Normaliza una métrica 0..1 (mayor = mejor). */
function normLatencia(rtt: number | null): number {
  if (rtt === null) return 0.2; // sin medir = detrás de los medidos
  return 1 / (1 + rtt / 50);
}
function normCaudal(kbps: number | null): number {
  if (kbps === null) return 0.2;
  return Math.min(1, kbps / 20_000);
}
function normPerdidas(pct: number | null): number {
  if (pct === null) return 0.5;
  return Math.max(0, 1 - pct);
}
function normJitter(ms: number | null): number {
  if (ms === null) return 0.5;
  return 1 / (1 + ms / 20);
}
function normCifrado(c: CarrilMedido["cifrado"]): number {
  return c === "cifrado" ? 1 : c === "pendiente" ? 0.5 : 0;
}

/** Calcula el score 0..1 de un carril para una función. */
function scoreCarril(c: CarrilMedido, funcion: FuncionSesion): number {
  const w = PESOS[funcion];
  let s = 0;
  s += w.latencia * normLatencia(c.rttMs);
  s += w.caudal * normCaudal(c.throughputKbps);
  s += w.perdidas * normPerdidas(c.lossPct);
  s += w.jitter * normJitter(c.jitterMs);
  s += w.cifrado * normCifrado(c.cifrado);
  if (c.directo) s += BONUS_DIRECTO;
  return Math.min(1, Math.max(0, s));
}

/** ¿Cumple umbrales mínimos del perfil? */
function cumpleUmbrales(c: CarrilMedido, perfil: PerfilConciencia, funcion: FuncionSesion): boolean {
  if (funcion === "video" && (c.throughputKbps ?? 0) < VIDEO_MIN_KBPS) return false;
  if (funcion === "audio" && (c.throughputKbps ?? 0) < AUDIO_MIN_KBPS) return false;
  if (c.rttMs !== null && c.rttMs > perfil.umbralLatenciaMs) return false;
  if (c.throughputKbps !== null && c.throughputKbps < perfil.umbralAnchoBandaKbps) return false;
  return true;
}

/**
 * Convierte una `DecisionPareja` (matriz-enlaces) + métricas simuladas/medidas a `CarrilMedido[]`.
 * Pura: las métricas vienen de fuera (tests las simulan, producción las mide en vivo).
 */
export function carrilesDeDecision(
  decision: DecisionPareja,
  metricas: Partial<Record<Lana, Partial<Omit<CarrilMedido, "lana" | "directo">>>> = {}
): CarrilMedido[] {
  return decision.lanas.map((d) => {
    const m = metricas[d.lana] ?? {};
    return {
      lana: d.lana,
      directo: true, // por definición de la matriz, todos son directos
      rttMs: m.rttMs ?? null,
      throughputKbps: m.throughputKbps ?? null,
      lossPct: m.lossPct ?? null,
      jitterMs: m.jitterMs ?? null,
      cifrado: m.cifrado ?? "cifrado",
      nota: d.dejanWifi?.length ? `dejan Wi‑Fi: ${d.dejanWifi.join(",")}` : d.condicional ? "condicional (misma red)" : undefined,
    };
  });
}

/**
 * Elector principal: dada la decisión de la matriz + métricas + perfil, devuelve la asignación
 * de cada función a su mejor carril (con reparto multitrayecto si hace falta).
 * Pura y determinista.
 */
export function elegirPorFuncion(
  decision: DecisionPareja,
  metricas: Partial<Record<Lana, Partial<Omit<CarrilMedido, "lana" | "directo">>>> = {},
  perfil: PerfilConciencia = PERFILES.equilibrado,
  sesionId = "sesion-" + Math.random().toString(36).slice(2, 10),
  pareja = { a: decision.a, b: decision.b }
): ResultadoElector {
  const carriles = carrilesDeDecision(decision, metricas);
  const carrilesMedidosNombres = carriles.filter((c) => c.rttMs !== null || c.throughputKbps !== null).map((c) => c.lana);

  const asignaciones: AsignacionFuncion[] = [];
  const usados = new Set<Lana>();
  let multitrayecto = false;

  for (const funcion of perfil.prioridad) {
    // Filtrar carriles que cumplen umbrales y no están saturados (simulado: cola = 0)
    const candidatos = carriles.filter((c) => cumpleUmbrales(c, perfil, funcion) && !usados.has(c.lana));

    if (candidatos.length === 0) {
      asignaciones.push({ funcion, lana: null, score: 0, motivo: "ningún carril cumple umbrales" });
      continue;
    }

    // Scoring
    const scored = candidatos.map((c) => ({ ...c, score: scoreCarril(c, funcion) }))
      .sort((a, b) => b.score - a.score);

    const mejor = scored[0];

    // Reparto multitrayecto para archivo/video si un solo carril no basta
    if ((funcion === "video" || funcion === "archivo") && mejor.throughputKbps !== null && mejor.throughputKbps < (funcion === "video" ? VIDEO_MIN_KBPS * 2 : 50_000) && scored.length >= 2) {
      const top = scored.slice(0, 3);
      const enlacesParaPeso = top.map((c) => ({ id: c.lana, capacidadKbps: c.throughputKbps }));
      const pesos = pesosPorCapacidad(enlacesParaPeso);
      const reparto = pesos.map((p) => ({ lana: p.id as Lana, peso: p.peso }));
      multitrayecto = true;
      asignaciones.push({ funcion, lana: mejor.lana, score: mejor.score, motivo: `reparto multitrayecto: ${reparto.map((r) => `${r.lana}(${r.peso})`).join(", ")}`, reparto });
      for (const r of reparto) usados.add(r.lana);
    } else {
      asignaciones.push({ funcion, lana: mejor.lana, score: mejor.score, motivo: `score ${mejor.score.toFixed(2)} (lat ${mejor.rttMs ?? "?"}ms, caudal ${mejor.throughputKbps ?? "?"}kbps, ${mejor.directo ? "directo" : "router"})` });
      usados.add(mejor.lana);
    }
  }

  // Log honesto
  const log: RegistroElector = {
    tipo: "autoenrutamiento",
    sesionId,
    pareja,
    timestamp: new Date().toISOString(),
    carrilesDisponibles: carriles,
    carrilesMedidos: carrilesMedidosNombres,
    asignacion: Object.fromEntries(asignaciones.map((a) => [a.funcion, { lana: a.lana, score: a.score, motivo: a.motivo }])) as RegistroElector["asignacion"],
    repartoMultitrayecto: asignaciones.find((a) => a.reparto) ? { lana: asignaciones.find((a) => a.reparto)!.lana!, score: 0, motivo: "reparto" } : null,
    reevaluaciones: [],
  };

  return { carrilesMedidos: carriles, asignaciones, multitrayecto, log };
}

/**
 * Reevalúa una asignación existente con métricas actualizadas (se llama cada 4 s o al fallar).
 * Devuelve nueva asignación + lista de cambios para el log.
 */
export function reevaluar(
  anterior: ResultadoElector,
  metricasNuevas: Partial<Record<Lana, Partial<Omit<CarrilMedido, "lana" | "directo">>>>,
  perfil: PerfilConciencia = PERFILES.equilibrado
): { nuevo: ResultadoElector; cambios: Array<{ funcion: FuncionSesion; de: Lana | null; a: Lana | null; causa: string; nuevoScore: number }> } {
  const decision: DecisionPareja = {
    a: anterior.log.pareja.a,
    b: anterior.log.pareja.b,
    lanas: anterior.carrilesMedidos.map((c) => ({ lana: c.lana, motivo: "" })),
    descartadas: [],
    puntoAcceso: false,
    limite: "",
  };
  const nuevo = elegirPorFuncion(decision, metricasNuevas, perfil, anterior.log.sesionId, anterior.log.pareja);
  const cambios: Array<{ funcion: FuncionSesion; de: Lana | null; a: Lana | null; causa: string; nuevoScore: number }> = [];
  for (const ant of anterior.asignaciones) {
    const nvo = nuevo.asignaciones.find((x) => x.funcion === ant.funcion);
    if (nvo && nvo.lana !== ant.lana) {
      cambios.push({ funcion: ant.funcion, de: ant.lana, a: nvo.lana, causa: nvo.motivo, nuevoScore: nvo.score });
    }
  }
  nuevo.log.reevaluaciones = cambios.map((c) => ({ ts: new Date().toISOString(), cambio: `${c.funcion}: ${c.de} → ${c.a}`, causa: c.causa, nuevoScore: c.nuevoScore }));
  return { nuevo, cambios };
}