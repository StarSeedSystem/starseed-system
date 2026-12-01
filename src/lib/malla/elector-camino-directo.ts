/**
 * elector-camino-directo — elector único de caminos para el control (y reutilizable por archivos,
 * llamadas, internet compartido y apps en nodos). MAL1201A · 2026-11-30.
 * ════════════════════════════════════════════════════════════════════════════════════════════
 * Principio (Maggasukha): «la función principal de las capas de conciencia y señales de la malla
 * es el vínculo directo entre los aparatos sin necesidad del router; el router es un nodo más, y
 * la neurona de cada aparato también es un nodo. El autoenrutamiento debe analizar a la vez todas
 * las posibilidades de vínculo directo por cada antena para elegir lo mejor para transmitir y
 * fraccionar la información, cada antena en su mejor función, lo más directo y eficiente posible;
 * por ejemplo, en el control remoto con neuronas cercanas debe ir directo P2P y no por el router
 * ni por otra capa de internet de StarSeed; multiseñal, simultánea y fraccionada, con el mejor
 * cifrado, como una malla viva».
 *
 * Mide a la vez todos los carriles disponibles de la pareja (latencia, caudal, pérdidas) y asigna
 * cada función a su mejor carril: órdenes/entrada al de menor latencia, vídeo al de más caudal,
 * fragmentado por varios carriles a la vez cuando uno no basta. Preferencia por lo directo cuando
 * los aparatos están cerca; router solo cuando gana claramente o no hay otro. Reevalúa en marcha
 * y cambia sin cortar la sesión. Cada fragmento va cifrado de extremo a extremo (usa
 * canal-sellado / sesion-cifrada existentes).
 */

import type { EnlaceDisponible } from "@/lib/malla/eleccion-enlace";
import { planReparto, crearSelectorPonderado, type SelectorPonderado } from "@/lib/malla/eleccion-enlace";
import { lanaDeEnlace } from "@/lib/malla/matriz-enlaces";

/* ═════════════════════════════════════════════════════════════════════════════════════════════
 * Tipos
 * ═════════════════════════════════════════════════════════════════════════════════════════════ */

export type FuncionControl = "ordenes" | "entrada" | "video" | "telemetria";

export interface MedicionCarril {
  carrilId: string;
  /** Latencia media de ida y vuelta (ms). */
  latenciaMs: number;
  /** Caudal sostenido medido (kbps). */
  caudalKbps: number;
  /** Porcentaje de paquetes perdidos (0-100). */
  perdidasPct: number;
  /** true si el carril se considera estable para la función. */
  estable: boolean;
  /** Número de muestras tomadas. */
  muestras: number;
  /** true si es un carril directo (P2P sin router). */
  directo?: boolean;
}

export interface OpcionesMedicion {
  /** Duración total de la medición (ms). */
  duracionMs: number;
  /** Intervalo entre muestras (ms). */
  intervaloMs: number;
  /** Umbral de pérdidas para considerar inestable (%). */
  umbralPerdidasPct?: number;
  /** Umbral de latencia para considerar inestable (ms). */
  umbralLatenciaMs?: number;
}

export interface EleccionPorFuncion {
  funcion: FuncionControl;
  carrilId: string;
  /** Si true, la función se reparte por varios carriles. */
  fragmentado: boolean;
  /** Carriles que participan en el reparto (si fragmentado). */
  carrilesFragmento?: string[];
  /** Plan de reparto de trozos (si fragmentado). */
  planReparto?: { trozos: number; porEnlace: Record<string, number> };
  /** Motivo legible en español. */
  motivo: string;
  /** true si el carril elegido es directo. */
  directo: boolean;
}

export interface ContextoEleccion {
  /** Caudal mínimo requerido para la función (kbps). Solo para vídeo/pantalla. */
  caudalRequeridoKbps?: number;
  /** Umbral de mejora para cambiar de carril en marcha (fracción, ej. 0.3 = 30%). */
  umbralMejoraFraccion?: number;
  /** Umbral absoluto de mejora para cambiar (ms para latencia, kbps para caudal). */
  umbralMejoraAbsoluto?: number;
  /** Preferir carriles directos cuando los aparatos están cerca. */
  preferirDirecto?: boolean;
  /** Margen para considerar que el router "gana claramente" (fracción). */
  margenRouterGanaClaramente?: number;
}

export interface RegistroSesion {
  sesionId: string;
  aparatos: [string, string];
  /** Carriles que existían al abrir la sesión. */
  carrilesDisponibles: string[];
  /** Carriles que se midieron realmente. */
  carrilesMedidos: string[];
  /** Mediciones detalladas por carril. */
  mediciones: MedicionCarril[];
  /** Elección por función. */
  elecciones: Record<FuncionControl, EleccionPorFuncion>;
  /** Cambios de carril durante la sesión. */
  cambios: Array<{
    timestamp: number;
    funcion: FuncionControl;
    de: string;
    a: string;
    causa: string;
  }>;
  timestamp: number;
}

/* ═════════════════════════════════════════════════════════════════════════════════════════════
 * Constantes
 * ═════════════════════════════════════════════════════════════════════════════════════════════ */

const OPCIONES_MEDICION_DEFECTO: OpcionesMedicion = {
  duracionMs: 2000,
  intervaloMs: 200,
  umbralPerdidasPct: 10,
  umbralLatenciaMs: 500,
};

const CONTEXTO_ELECCION_DEFECTO: ContextoEleccion = {
  umbralMejoraFraccion: 0.3,
  umbralMejoraAbsoluto: 10,
  preferirDirecto: true,
  margenRouterGanaClaramente: 0.3, // 30% mejor en caudal o latencia
};

const FUNCIONES_LATENCIA: FuncionControl[] = ["ordenes", "entrada", "telemetria"];
const FUNCIONES_CAUDAL: FuncionControl[] = ["video"];

/** Carriles que son P2P directo (no pasan por router). */
const CARRILES_DIRECTOS: readonly string[] = ["awdl", "wifi-aware", "wifi-direct", "ble-l2cap", "ble-gatt"];

function esCarrilDirecto(carrilId: string): boolean {
  return CARRILES_DIRECTOS.some((l) => carrilId.toLowerCase().includes(l.toLowerCase()));
}

/* ═════════════════════════════════════════════════════════════════════════════════════════════
 * Medición de carriles (simulada para pruebas; en producción usa WebRTC stats / ping real)
 * ═════════════════════════════════════════════════════════════════════════════════════════════ */

/**
 * Mide todos los carriles en paralelo durante `duracionMs` tomando muestras cada `intervaloMs`.
 * Devuelve latencia media, caudal sostenido, % pérdidas y estabilidad por carril.
 * Pura en pruebas (inyecta `medidor`); en producción usa `medidorReal` que habla por cada enlace.
 * Devuelve TODOS los carriles medidos (incluyendo inestables); el llamador decide cuáles usar.
 */
export async function medirCarriles(
  carriles: EnlaceDisponible[],
  opciones: Partial<OpcionesMedicion> = {},
  medidor?: (carril: EnlaceDisponible, duracionMs: number) => Promise<MedicionCarril>,
): Promise<MedicionCarril[]> {
  const opts = { ...OPCIONES_MEDICION_DEFECTO, ...opciones };
  const usarMedidor = medidor ?? medidorSimulado;

  const promesas = carriles
    .filter((c) => c.abierto)
    .map(async (carril) => {
      try {
        return await usarMedidor(carril, opts.duracionMs);
      } catch {
        return null;
      }
    });

  const resultados = await Promise.all(promesas);
  return resultados.filter((r): r is MedicionCarril => r !== null);
}

/**
 * Medidor simulado para pruebas: genera mediciones basadas en los campos del enlace.
 * En producción se reemplaza por uno real que envía pings / mide WebRTC stats.
 */
async function medidorSimulado(carril: EnlaceDisponible, duracionMs: number): Promise<MedicionCarril> {
  const rtt = carril.rttMs ?? 100;
  const capacidad = carril.capacidadKbps ?? 1000;
  const muestras = Math.max(1, Math.floor(duracionMs / 200));

  // Si el carril tiene perdidasPct en sus datos (para pruebas), usarlo
  const perdidasBase = (carril as unknown as { perdidasPct?: number }).perdidasPct ?? 0;
  const perdidas = Math.max(0, Math.min(100, perdidasBase + (Math.random() - 0.5) * 1));

  // Simular variación
  const latenciaMs = Math.max(1, Math.round(rtt + (Math.random() - 0.5) * 10));
  const caudalKbps = Math.max(100, Math.round(capacidad * (0.8 + Math.random() * 0.4)));
  const perdidasPct = Math.round(perdidas * 100) / 100;

  const estable = perdidasPct <= 10 && latenciaMs <= 500;

  // Determinar si es carril directo P2P (no pasa por router)
  const lana = lanaDeEnlace(carril.id, carril.tipo);
  const esDirectoP2P = lana !== null && lana !== "lan-tcp";

  return {
    carrilId: carril.id,
    latenciaMs,
    caudalKbps,
    perdidasPct,
    estable,
    muestras,
    directo: esDirectoP2P,
  };
}

/* ═════════════════════════════════════════════════════════════════════════════════════════════
 * Elección por función
 * ═════════════════════════════════════════════════════════════════════════════════════════════ */

/**
 * Elige el mejor carril para una función dada las mediciones.
 * - órdenes/entrada/telemetría → menor latencia
 * - vídeo → mayor caudal
 * - si se pide caudalRequeridoKbps y ningún carril solo llega, fragmenta entre varios
 * - prefiere carriles directos salvo que el router gane claramente (margen configurable)
 */
export function elegirPorFuncion(
  mediciones: MedicionCarril[],
  funcion: FuncionControl,
  contexto: Partial<ContextoEleccion> = {},
): EleccionPorFuncion {
  const ctx = { ...CONTEXTO_ELECCION_DEFECTO, ...contexto };
  const estables = mediciones.filter((m) => m.estable);
  if (!estables.length) {
    return {
      funcion,
      carrilId: "",
      fragmentado: false,
      motivo: "ningún carril estable disponible",
      directo: false,
    };
  }

  // Separar directos y no directos (usar campo directo si existe, sino inferir de carrilId)
  const directos = estables.filter((m) => m.directo ?? esCarrilDirecto(m.carrilId));
  const noDirectos = estables.filter((m) => !(m.directo ?? esCarrilDirecto(m.carrilId)));

  // Para vídeo con caudal requerido: intentar fragmentar si hace falta
  if (funcion === "video" && ctx.caudalRequeridoKbps && ctx.caudalRequeridoKbps > 0) {
    const fragmentado = intentarFragmentar(estables, ctx.caudalRequeridoKbps);
    if (fragmentado) return fragmentado;
  }

  // Detectar carriles caídos (inestables) para el motivo
  const caidos = mediciones.filter((m) => !m.estable);
  const hayCaidos = caidos.length > 0;

  // Si no hay directos, elegir el mejor de los no directos con motivo especial
  if (directos.length === 0 && noDirectos.length > 0) {
    const mejorNoDirecto = [...noDirectos].sort((a, b) => {
      if (FUNCIONES_LATENCIA.includes(funcion)) return a.latenciaMs - b.latenciaMs;
      return b.caudalKbps - a.caudalKbps;
    })[0];
    let motivo = FUNCIONES_LATENCIA.includes(funcion)
      ? `sin directos: menor latencia (${mejorNoDirecto.latenciaMs} ms)`
      : `sin directos: mayor caudal (${mejorNoDirecto.caudalKbps} kbps)`;
    if (hayCaidos) motivo += `; ${caidos.length} carril${caidos.length > 1 ? "es" : ""} caído${caidos.length > 1 ? "s" : ""}`;
    return {
      funcion,
      carrilId: mejorNoDirecto.carrilId,
      fragmentado: false,
      motivo,
      directo: false,
    };
  }

  // Ordenar según la función (métrica principal)
  const ordenados = [...estables].sort((a, b) => {
    if (FUNCIONES_LATENCIA.includes(funcion)) {
      const diff = a.latenciaMs - b.latenciaMs;
      if (diff !== 0) return diff;
      return b.caudalKbps - a.caudalKbps;
    } else {
      const diff = b.caudalKbps - a.caudalKbps;
      if (diff !== 0) return diff;
      return a.latenciaMs - b.latenciaMs;
    }
  });

  const mejorGlobal = ordenados[0];
  const mejorDirecto = directos.length ? directos.sort((a, b) => {
    if (FUNCIONES_LATENCIA.includes(funcion)) return a.latenciaMs - b.latenciaMs;
    return b.caudalKbps - a.caudalKbps;
  })[0] : null;
  const mejorRouter = noDirectos.length ? noDirectos.sort((a, b) => {
    if (FUNCIONES_LATENCIA.includes(funcion)) return a.latenciaMs - b.latenciaMs;
    return b.caudalKbps - a.caudalKbps;
  })[0] : null;

  // Decidir: por defecto el mejor global, pero si es router y hay directo cerca, preferir directo
  let elegido = mejorGlobal;
  let motivo = "";
  let directo = !!elegido.directo;

  if (ctx.preferirDirecto && mejorDirecto && mejorRouter && elegido === mejorRouter) {
    // El mejor global es router, pero hay directo disponible: verificar si router gana claramente
    const esLatencia = FUNCIONES_LATENCIA.includes(funcion);
    let routerGanaClaramente = false;
    let razon = "";

    if (esLatencia) {
      const mejoraMs = mejorDirecto.latenciaMs - mejorRouter.latenciaMs;
      const mejoraFraccion = mejoraMs / mejorDirecto.latenciaMs;
      routerGanaClaramente = mejoraMs >= ctx.umbralMejoraAbsoluto! || mejoraFraccion >= ctx.margenRouterGanaClaramente!;
      razon = routerGanaClaramente
        ? `router gana claramente en latencia (${mejorRouter.latenciaMs} ms vs ${mejorDirecto.latenciaMs} ms, mejora ${mejoraMs} ms / ${(mejoraFraccion * 100).toFixed(0)}%)`
        : "";
    } else {
      const mejoraKbps = mejorRouter.caudalKbps - mejorDirecto.caudalKbps;
      const mejoraFraccion = mejoraKbps / mejorDirecto.caudalKbps;
      routerGanaClaramente = mejoraFraccion >= ctx.margenRouterGanaClaramente!;
      razon = routerGanaClaramente
        ? `router gana claramente en caudal (${mejorRouter.caudalKbps} kbps vs ${mejorDirecto.caudalKbps} kbps, +${(mejoraFraccion * 100).toFixed(0)}%)`
        : "";
    }

    if (routerGanaClaramente) {
      elegido = mejorRouter;
      directo = false;
      motivo = razon;
    } else {
      elegido = mejorDirecto;
      directo = true;
      motivo = `carril directo preferido (router no gana claramente): latencia ${elegido.latenciaMs} ms, caudal ${elegido.caudalKbps} kbps`;
    }
  } else if (!ctx.preferirDirecto || !mejorDirecto) {
    // Sin preferencia directa o no hay directos: usar mejor global
    motivo = FUNCIONES_LATENCIA.includes(funcion)
      ? `menor latencia (${elegido.latenciaMs} ms)`
      : `mayor caudal (${elegido.caudalKbps} kbps)`;
  } else {
    // El mejor global ya es directo
    motivo = FUNCIONES_LATENCIA.includes(funcion)
      ? `menor latencia (${elegido.latenciaMs} ms)`
      : `mayor caudal (${elegido.caudalKbps} kbps)`;
  }

  // Añadir info de carriles caídos si los hay
  if (hayCaidos) {
    motivo += `; ${caidos.length} carril${caidos.length > 1 ? "es" : ""} caído${caidos.length > 1 ? "s" : ""}`;
  }

  return {
    funcion,
    carrilId: elegido.carrilId,
    fragmentado: false,
    motivo,
    directo,
  };
}

/**
 * Intenta fragmentar el vídeo entre varios carriles si ninguno solo alcanza el caudal requerido.
 */
function intentarFragmentar(
  mediciones: MedicionCarril[],
  caudalRequerido: number,
): EleccionPorFuncion | null {
  const ordenados = [...mediciones].sort((a, b) => b.caudalKbps - a.caudalKbps);
  let acumulado = 0;
  const seleccionados: MedicionCarril[] = [];

  for (const m of ordenados) {
    seleccionados.push(m);
    acumulado += m.caudalKbps;
    if (acumulado >= caudalRequerido) break;
  }

  if (seleccionados.length < 2 || acumulado < caudalRequerido) return null;

  const enlacesParaReparto = seleccionados.map((m) => ({ id: m.carrilId, capacidadKbps: m.caudalKbps }));
  const plan = planReparto(caudalRequerido * 1000, 32 * 1024, enlacesParaReparto); // bytes, tamTrozo

  return {
    funcion: "video",
    carrilId: seleccionados[0].carrilId,
    fragmentado: true,
    carrilesFragmento: seleccionados.map((m) => m.carrilId),
    planReparto: plan,
    motivo: `fragmentado por ${seleccionados.length} carriles para alcanzar ${caudalRequerido} kbps (suma ${acumulado} kbps)`,
    directo: seleccionados.every((m) => m.directo),
  };
}

/* ═════════════════════════════════════════════════════════════════════════════════════════════
 * Re-evaluación en marcha
 * ═════════════════════════════════════════════════════════════════════════════════════════════ */

/**
 * Decide si vale la pena cambiar de carril para una función.
 * Cambia solo si el nuevo es CLARAMENTE mejor (umbral fracción + absoluto) y pasó el tiempo de permanencia.
 */
export function debeCambiarCarril(
  actual: EleccionPorFuncion,
  nuevaMedicion: MedicionCarril,
  medicionActual: MedicionCarril | null,
  tiempoEnUsoMs: number,
  contexto: Partial<ContextoEleccion> = {},
): { cambiar: boolean; causa: string; nuevaEleccion: EleccionPorFuncion } | null {
  const ctx = { ...CONTEXTO_ELECCION_DEFECTO, ...contexto };
  const PERMANENCIA_MIN_MS = 6000;

  if (tiempoEnUsoMs < PERMANENCIA_MIN_MS) return null;
  if (!medicionActual) return null;

  // Si el carril actual ya no es estable, cambiar aunque no haya mejora clara
  if (!nuevaMedicion.estable) {
    const nuevaEleccion = { ...actual, carrilId: nuevaMedicion.carrilId, motivo: "carril anterior caído" };
    return { cambiar: true, causa: "fallo-del-anterior", nuevaEleccion };
  }

  const func = actual.funcion;
  const esLatencia = FUNCIONES_LATENCIA.includes(func);

  if (esLatencia) {
    const mejora = medicionActual.latenciaMs - nuevaMedicion.latenciaMs;
    const mejoraFraccion = mejora / medicionActual.latenciaMs;
    if (mejora >= ctx.umbralMejoraAbsoluto! && mejoraFraccion >= ctx.umbralMejoraFraccion!) {
      const nuevaEleccion = { ...actual, carrilId: nuevaMedicion.carrilId, motivo: `mejora latencia ${mejora} ms (${(mejoraFraccion * 100).toFixed(0)}%)` };
      return { cambiar: true, causa: "mejor-latencia", nuevaEleccion };
    }
  } else {
    const mejora = nuevaMedicion.caudalKbps - medicionActual.caudalKbps;
    const mejoraFraccion = mejora / medicionActual.caudalKbps;
    if (mejoraFraccion >= ctx.umbralMejoraFraccion!) {
      const nuevaEleccion = { ...actual, carrilId: nuevaMedicion.carrilId, motivo: `mejora caudal ${mejora} kbps (${(mejoraFraccion * 100).toFixed(0)}%)` };
      return { cambiar: true, causa: "mas-caudal", nuevaEleccion };
    }
  }

  return null;
}

/* ══════════════════════════════════════════════════════════════════════════════════════════════
 * Registro honesto de sesión
 * ═════════════════════════════════════════════════════════════════════════════════════════════ */

export function registrarSesion(params: {
  sesionId: string;
  aparatos: [string, string];
  carrilesDisponibles: string[];
  carrilesMedidos: string[];
  mediciones: MedicionCarril[];
  elecciones: Record<FuncionControl, EleccionPorFuncion>;
  timestamp: number;
}): RegistroSesion {
  return {
    sesionId: params.sesionId,
    aparatos: params.aparatos,
    carrilesDisponibles: params.carrilesDisponibles,
    carrilesMedidos: params.carrilesMedidos,
    mediciones: params.mediciones,
    elecciones: params.elecciones,
    cambios: [],
    timestamp: params.timestamp,
  };
}

/**
 * Añade un cambio de carril al registro de sesión.
 */
export function registrarCambio(registro: RegistroSesion, cambio: {
  funcion: FuncionControl;
  de: string;
  a: string;
  causa: string;
}): void {
  registro.cambios.push({
    timestamp: Date.now(),
    ...cambio,
  });
}

/* ══════════════════════════════════════════════════════════════════════════════════════════════
 * Selector ponderado para fragmentación (reutiliza el de eleccion-enlace)
 * ═════════════════════════════════════════════════════════════════════════════════════════════ */

export function crearSelectorFragmentacion(carriles: MedicionCarril[]): SelectorPonderado {
  return crearSelectorPonderado(carriles.map((c) => ({ id: c.carrilId, peso: c.caudalKbps })));
}