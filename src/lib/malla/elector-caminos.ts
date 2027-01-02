/**
 * elector-caminos — elector único de caminos para el control remoto y reutilizable
 * (archivos, llamadas, internet compartido, apps en nodos).
 * ═══════════════════════════════════════════════════════════════════════════════
 * Módulo PURO (sin red, sin DOM, sin `node:*`): mide a la vez todos los carriles
 * disponibles de la pareja (latencia, caudal, pérdidas) y asigna cada función a su
 * mejor carril — entrada y órdenes al de menor latencia, vídeo al de más caudal,
 * fragmentado por varios carriles a la vez cuando uno no basta —, con preferencia
 * por lo directo cuando los aparatos están cerca y el router solo cuando gana
 * claramente o no hay otro. Reevalúa en marcha y cambia sin cortar la sesión.
 * El cifrado de extremo a extremo es de canal-sellado / sesion-cifrada: aquí solo se
 * eligen carriles. Registro honesto: qué carriles había, cuáles se midieron, por qué
 * ganó cada uno y qué carril toca a cada función (plan).
 * Contrato: architecture/autoenrutamiento-directo-primero.md
 */

import { EnlaceDisponible, DestinoTransporte } from "./eleccion-enlace";
import type { Lana } from "./matriz-enlaces";
import { lanaDeEnlace } from "./matriz-enlaces";
import { alcanzaDestino, crearSelectorPonderado, pesosPorCapacidad } from "./eleccion-enlace";
import { esTramaSesionCifrada, type Testigo } from "./testigo-trozos"; // LAB1220E

/** Carril real de un enlace: el Wi‑Fi directo viaja como `nativo:<ip>`, igual que la red local. */
export function lanaReal(id: string, tipo: string, esWifiDirecto: (id: string) => boolean = () => false): Lana | null {
  return esWifiDirecto(id) ? "wifi-direct" : lanaDeEnlace(id, tipo);
}

/** Directo = sin router. La red local (`lan-tcp`) y los canales de cuenta o vínculo no lo son.
 * También se considera directo a las conexiones NectarLink (red local P2P sin router). */
export function esSinRouter(lana: Lana | null, idEnlace?: string): boolean {
  if (idEnlace !== undefined) {
    const enlace: EnlaceDisponible = {
      id: idEnlace,
      tipo: "local",
      etiqueta: idEnlace,
      alcanza: { syncDeviceId: "B" },
      abierto: true,
      sinInternet: false,
      admite: { mensaje: true, archivo: true, flujo: false },
    };
    if (esNectarLink(enlace)) return true;
  }
  return lana !== null && lana !== "lan-tcp";
}

/** Identifica si un enlace es una conexión NectarLink (directa P2P por red local). */
export function esNectarLink(enlace: EnlaceDisponible): boolean {
  const idLower = (enlace.id || "").toLowerCase();
  const tipoLower = (enlace.tipo || "").toLowerCase();
  return (
    idLower.startsWith("nectarlink:") ||
    idLower.startsWith("phone:") ||
    tipoLower === "nectarlink" ||
    (idLower.includes("local") && /^\d+\.\d+\.\d+\.\d+$/.test(idLower.split(":")[1] ?? ""))
  );
}

/**
 * Latencias SOLO para comparar: la de un carril con router cuenta `factor` veces, así el router
 * gana únicamente cuando es claramente mejor. No toca la lista original ni inventa medidas.
 */
export function penalizarRouter<T extends { enlaceId: string; rttMs: number | null }>(
  lista: readonly T[],
  sinRouter: (id: string) => boolean,
  factor = 1.5,
): T[] {
  return lista.map((x) => (x.rttMs === null || sinRouter(x.enlaceId) ? x : { ...x, rttMs: x.rttMs * factor }));
}

/** Funciones de una sesión de control que necesitan camino. */
export type FuncionControl = "video" | "entrada" | "ordenes" | "telemetria";

/** Métricas medidas de un carril. */
export interface MetricasCarril {
  /** Latencia de ida y vuelta en ms (null = sin medir). */
  rttMs: number | null;
  /** Caudal medido en kbps (null = sin medir). */
  caudalKbps: number | null;
  /** Porcentaje de pérdida de paquetes (0-100, null = sin medir). */
  perdidaPct: number | null;
  /** Timestamp de la última medición (epoch ms). */
  medidoEn: number;
  /** Si el carril es directo (sin router/hotspot). */
  directo: boolean;
  /** Lana de la matriz a la que pertenece este enlace. */
  lana: Lana | null;
}

/** Un carril con sus métricas y su enlace origen. */
export interface CarrilesConMetricas {
  enlace: EnlaceDisponible;
  metricas: MetricasCarril;
}

/** Resultado de la elección: qué carril lleva cada función. */
export interface EleccionCarriles {
  /** Carril asignado a cada función (id del enlace). */
  asignacion: Record<FuncionControl, string | null>;
  /** Carril principal para fragmentación de vídeo (el de más caudal). */
  principalVideo: string | null;
  /** Carriles adicionales para fragmentar vídeo (ordenados por caudal). */
  fragmentacionVideo: string[];
  /** Motivo de cada asignación (para registro honesto). */
  motivos: Record<FuncionControl, string>;
  /** Carriles medidos y sus métricas. */
  medidos: CarrilesConMetricas[];
  /** Carriles disponibles pero no medidos (con motivo). */
  noMedidos: Array<{ enlace: EnlaceDisponible; motivo: string }>;
}

/** Opciones para el elector. */
export interface OpcionesElector {
  /** Funciones que deben asignarse (por defecto: todas). */
  funciones?: FuncionControl[];
  /** Umbral mínimo de caudal para considerar fragmentar vídeo (kbps). */
  umbralFragmentacionKbps?: number;
  /** Factor de preferencia por lo directo (1.0 = igual, >1.0 = prefiere directo). */
  factorDirecto?: number;
  /** Ventana de re-evaluación en ms (0 = no re-evaluar automáticamente). */
  ventanaReevaluacionMs?: number;
  /** Histéresis para cambiar de carril: mejora mínima relativa (0.3 = 30%). */
  histesisMejoraRelativa?: number;
  /** Histéresis absoluta en ms para latencia. */
  histesisMs?: number;
}

/** Estado interno del elector para re-evaluación con histéresis. */
export interface EstadoElector {
  ultimaEleccion: EleccionCarriles | null;
  ultimaEvaluacion: number;
  asignacionActual: Record<FuncionControl, string | null>;
}

/** Configuración por defecto. */
export const CONFIG_DEFECTO: Required<OpcionesElector> = {
  funciones: ["video", "entrada", "ordenes", "telemetria"],
  umbralFragmentacionKbps: 5000,
  factorDirecto: 1.5,
  ventanaReevaluacionMs: 5000,
  histesisMejoraRelativa: 0.3,
  histesisMs: 15,
};

/**
 * Evalúa todos los enlaces disponibles y devuelve sus métricas.
 * En pruebas, `medirCarril` es una función inyectada que simula la medición.
 * En producción la inyecta `control-remoto/medio-estado.ts` con lo que trae cada enlace.
 */
export async function evaluarCarriles(
  enlaces: EnlaceDisponible[],
  destino: DestinoTransporte,
  medirCarril: (enlace: EnlaceDisponible) => Promise<MetricasCarril>
): Promise<{ medidos: CarrilesConMetricas[]; noMedidos: Array<{ enlace: EnlaceDisponible; motivo: string }> }> {
  const medidos: CarrilesConMetricas[] = [];
  const noMedidos: Array<{ enlace: EnlaceDisponible; motivo: string }> = [];

  // Todos a la vez: un carril lento no retrasa la medida de los demás.
  await Promise.all(
    enlaces.map(async (enlace) => {
      if (!enlace.abierto) {
        noMedidos.push({ enlace, motivo: "enlace cerrado" });
        return;
      }
      if (!alcanzaDestino(enlace, destino)) {
        noMedidos.push({ enlace, motivo: "no llega al destino" });
        return;
      }
      try {
        medidos.push({ enlace, metricas: await medirCarril(enlace) });
      } catch (e) {
        noMedidos.push({ enlace, motivo: `fallo al medir: ${e instanceof Error ? e.message : String(e)}` });
      }
    }),
  );

  return { medidos, noMedidos };
}

/**
 * Puntúa un carril para una función concreta.
 * - entrada/ordenes: prioriza latencia baja (puntuación inversa a RTT).
 * - video: prioriza caudal alto.
 * - telemetria: flexible, prefiere directo.
 * Aplica factor de preferencia por lo directo.
 */
function puntuarCarril(
  carril: CarrilesConMetricas,
  funcion: FuncionControl,
  factorDirecto: number
): number {
  const { metricas } = carril;
  const rtt = metricas.rttMs ?? 9999;
  const caudal = metricas.caudalKbps ?? 0;
  // Sin medida no se castiga: el registro sigue diciendo «sin medir».
  const perdida = metricas.perdidaPct ?? 0;
  const esDirecto = metricas.directo ? factorDirecto : 1.0;

  // Penaliza pérdida alta
  if (perdida > 50) return -1000 * esDirecto;

  switch (funcion) {
    case "entrada":
    case "ordenes":
      // Menor latencia gana. Si no hay medida, RTT muy alto.
      return (10000 / (rtt + 1)) * esDirecto * (1 - perdida / 100);
    case "video":
      // Mayor caudal gana. Si no hay medida, caudal 0.
      return caudal * esDirecto * (1 - perdida / 100);
    case "telemetria":
      // Flexible: prefiere directo y algo de caudal.
      return (caudal / 100 + (metricas.directo ? 100 : 0)) * esDirecto;
    default:
      return 0;
  }
}

/**
 * Elige los mejores carriles para cada función.
 * Para vídeo, si el mejor no alcanza el umbral de fragmentación, añade carriles
 * adicionales ordenados por caudal (selector ponderado).
 */
function elegirCarriles(
  medidos: CarrilesConMetricas[],
  opciones: Required<OpcionesElector>
): EleccionCarriles {
  const asignacion: Record<FuncionControl, string | null> = {
    video: null,
    entrada: null,
    ordenes: null,
    telemetria: null,
  };
  const motivos: Record<FuncionControl, string> = {
    video: "",
    entrada: "",
    ordenes: "",
    telemetria: "",
  };

  if (medidos.length === 0) {
    return {
      asignacion,
      principalVideo: null,
      fragmentacionVideo: [],
      motivos,
      medidos,
      noMedidos: [],
    };
  }

  // Para cada función, elige el carril con mayor puntuación
  for (const funcion of opciones.funciones) {
    const mejor = medidos.reduce((mejor, actual) => {
      const pMejor = puntuarCarril(mejor, funcion, opciones.factorDirecto);
      const pActual = puntuarCarril(actual, funcion, opciones.factorDirecto);
      return pActual > pMejor ? actual : mejor;
    });

    asignacion[funcion] = mejor.enlace.id;
    const m = mejor.metricas;
    const directo = m.directo ? "directo" : "con router";
    const rttStr = m.rttMs !== null ? `${m.rttMs} ms` : "sin medir";
    const caudalStr = m.caudalKbps !== null ? `${m.caudalKbps} kbps` : "sin medir";
    const lanaStr = m.lana ? ` (${m.lana})` : "";

    motivos[funcion] = `${funcion} → ${mejor.enlace.etiqueta} (${directo}${lanaStr}): RTT ${rttStr}, caudal ${caudalStr}, pérdida ${m.perdidaPct !== null ? m.perdidaPct + "%" : "sin medir"}`;
  }

  // Fragmentación de vídeo: si el principal no basta, añade carriles por caudal
  const principalVideo = asignacion.video;
  const fragmentacionVideo: string[] = [];

  if (principalVideo) {
    const principal = medidos.find((c) => c.enlace.id === principalVideo);
    if (principal && principal.metricas.caudalKbps !== null && principal.metricas.caudalKbps < opciones.umbralFragmentacionKbps) {
      // Ordena el resto por caudal descendente y añade hasta cubrir
      const otros = medidos
        .filter((c) => c.enlace.id !== principalVideo)
        .sort((a, b) => (b.metricas.caudalKbps ?? 0) - (a.metricas.caudalKbps ?? 0));

      let caudalAcumulado = principal.metricas.caudalKbps;
      for (const c of otros) {
        if (c.metricas.caudalKbps === null) continue;
        fragmentacionVideo.push(c.enlace.id);
        caudalAcumulado += c.metricas.caudalKbps;
        if (caudalAcumulado >= opciones.umbralFragmentacionKbps) break;
      }
    }
  }

  return {
    asignacion,
    principalVideo,
    fragmentacionVideo,
    motivos,
    medidos,
    noMedidos: [],
  };
}

/**
 * Elector principal: dada la lista de enlaces y el destino, elige los carriles.
 * `medirCarril` es inyectable para pruebas; en producción usa la medición real.
 */
export async function elegirCarrilesParaControl(
  enlaces: EnlaceDisponible[],
  destino: DestinoTransporte,
  medirCarril: (enlace: EnlaceDisponible) => Promise<MetricasCarril>,
  opciones: OpcionesElector = {}
): Promise<EleccionCarriles> {
  const opts = { ...CONFIG_DEFECTO, ...opciones };
  const { medidos, noMedidos } = await evaluarCarriles(enlaces, destino, medirCarril);
  const eleccion = elegirCarriles(medidos, opts);
  return { ...eleccion, noMedidos };
}

/**
 * Re-evalúa con histéresis: solo cambia si la mejora es clara y pasó el tiempo.
 * Devuelve la nueva elección si cambió, o null si se mantiene la actual.
 */
export function reevaluarConHistesis(
  estado: EstadoElector,
  nuevaEleccion: EleccionCarriles,
  ahora: number,
  opciones: Required<OpcionesElector>
): EleccionCarriles | null {
  if (!estado.ultimaEleccion) return nuevaEleccion;

  const enVentana = ahora - estado.ultimaEvaluacion < opciones.ventanaReevaluacionMs;
  let cambia = false;
  const asignacionNueva: Record<FuncionControl, string | null> = { ...estado.asignacionActual };

  for (const funcion of opciones.funciones) {
    const actualId = estado.asignacionActual[funcion];
    const nuevaId = nuevaEleccion.asignacion[funcion];
    if (actualId === nuevaId) continue;

    // El carril en uso ya no está: se cambia al instante, sin ventana ni histéresis.
    const actualHoy = nuevaEleccion.medidos.find((c) => c.enlace.id === actualId);
    if (!actualId || !actualHoy) {
      asignacionNueva[funcion] = nuevaId;
      cambia = true;
      continue;
    }
    const nueva = nuevaEleccion.medidos.find((c) => c.enlace.id === nuevaId);
    if (enVentana || !nuevaId || !nueva) continue;
    const actual = estado.ultimaEleccion.medidos.find((c) => c.enlace.id === actualId) ?? actualHoy;

    let mejora: boolean;
    if (nueva.metricas.directo && !actual.metricas.directo) {
      // Directo primero: el elector ya lo puntuó por encima del router.
      mejora = true;
    } else if (funcion === "video") {
      const antes = actual.metricas.caudalKbps ?? 0;
      mejora = ((nueva.metricas.caudalKbps ?? 0) - antes) / Math.max(antes, 1) >= opciones.histesisMejoraRelativa;
    } else {
      const antes = actual.metricas.rttMs ?? 9999;
      const ganancia = antes - (nueva.metricas.rttMs ?? 9999);
      mejora = ganancia >= opciones.histesisMs && ganancia / antes >= opciones.histesisMejoraRelativa;
    }
    if (mejora) {
      asignacionNueva[funcion] = nuevaId;
      cambia = true;
    }
  }

  if (!cambia) return null;

  // El motivo describe el carril que de verdad queda: el nuevo si cambió, el de antes si se mantiene.
  const motivos = { ...nuevaEleccion.motivos };
  for (const f of opciones.funciones) {
    motivos[f] =
      asignacionNueva[f] !== estado.asignacionActual[f]
        ? `CAMBIO: ${nuevaEleccion.motivos[f]} (mejora con histéresis o carril caído)`
        : estado.ultimaEleccion.motivos[f];
  }
  const sigueVideo = asignacionNueva.video === nuevaEleccion.asignacion.video;

  return {
    ...nuevaEleccion,
    asignacion: asignacionNueva,
    motivos,
    principalVideo: asignacionNueva.video,
    fragmentacionVideo: sigueVideo ? nuevaEleccion.fragmentacionVideo : [],
  };
}

/**
 * Crea un selector ponderado para fragmentar vídeo por varios carriles.
 * Usa la capacidad medida de cada carril como peso.
 */
export function crearSelectorFragmentacionVideo(carriles: CarrilesConMetricas[]): ReturnType<typeof crearSelectorPonderado> {
  return crearSelectorPonderado(
    pesosPorCapacidad(
      carriles.map((c) => ({ id: c.enlace.id, capacidadKbps: c.metricas.caudalKbps }))
    )
  );
}

/** (LAB1220E) Flujo e índice de una trama de vídeo sellada (`nl.cif`: sesión y contador); null si no tiene esa forma. */
function idTramaVideo(trama: string): { flujo: string | null; indice: number | null; sellada: boolean } {
  const sellada = esTramaSesionCifrada(trama);
  if (!sellada) return { flujo: null, indice: null, sellada };
  try {
    const o = JSON.parse(trama) as { s: string; n: number };
    return { flujo: o.s, indice: o.n, sellada };
  } catch {
    return { flujo: null, indice: null, sellada: false };
  }
}

function anotarVideo(t: Testigo | undefined, tramo: string, tipo: "carril" | "destino", trama: string): void {
  if (!t) return;
  const id = idTramaVideo(trama);
  t.anotar({ tramo, tipo, clase: "video", transferencia: id.flujo, indice: id.indice, datos: trama, sellado: id.sellada });
}

/**
 * (LAB1220E) Reparte los trozos de vídeo YA SELLADOS (tramas `nl.cif` de `sesion-cifrada`) por el carril principal y los
 * de fragmentación de la elección, en proporción al caudal medido (selector ponderado): cada trozo sale por UN solo
 * carril; si uno no lo acepta, se prueba otro en esa vuelta. El testigo de cada carril (solo si una orden de prueba lo
 * encendió) anota tamaño, huella y si la trama tiene la forma sellada; nunca el contenido. Puro: el envío se inyecta.
 */
export function repartirTrozosVideo(
  eleccion: EleccionCarriles,
  tramas: readonly string[],
  enviar: (carrilId: string, trama: string) => boolean,
  opc: { testigos?: Record<string, Testigo | undefined> } = {},
): { reparto: Record<string, number>; sinSalir: number[] } {
  const ids = [eleccion.principalVideo, ...eleccion.fragmentacionVideo].filter((x): x is string => !!x);
  const carriles = eleccion.medidos.filter((c) => ids.includes(c.enlace.id));
  const selector = crearSelectorFragmentacionVideo(carriles);
  const reparto: Record<string, number> = Object.fromEntries(ids.map((id) => [id, 0]));
  const sinSalir: number[] = [];
  tramas.forEach((trama, i) => {
    const probados = new Set<string>();
    for (let k = 0; k < ids.length; k++) {
      const id = selector.siguiente(probados) ?? (ids.length === 1 && !probados.has(ids[0]) ? ids[0] : null);
      if (!id) break;
      probados.add(id);
      let ok = false;
      try {
        ok = enviar(id, trama);
      } catch {
        ok = false;
      }
      if (!ok) continue;
      reparto[id] = (reparto[id] ?? 0) + 1;
      try {
        anotarVideo(opc.testigos?.[id], `carril:${id}`, "carril", trama);
      } catch {
        /* solo testigo */
      }
      return;
    }
    sinSalir.push(i);
  });
  return { reparto, sinSalir };
}

/** (LAB1220E) El que recibe el vídeo anota en su testigo cada trama que le llega (antes de abrirla). */
export function anotarTrozoVideoRecibido(testigo: Testigo | undefined, trama: string): void {
  try {
    anotarVideo(testigo, "destino", "destino", trama);
  } catch {
    /* solo testigo */
  }
}

/**
 * Genera el registro honesto de una sesión: qué carriles había, cuáles se midieron,
 * por qué ganó cada uno y por dónde viajó cada función.
 */
export function generarRegistroSesion(eleccion: EleccionCarriles, duracionMs?: number): string {
  const lineas: string[] = [];
  lineas.push("=== REGISTRO HONESTO DE SESIÓN DE CONTROL ===");
  lineas.push(`Timestamp: ${new Date().toISOString()}`);
  if (duracionMs !== undefined) lineas.push(`Duración: ${Math.round(duracionMs / 1000)} s`);
  lineas.push("");

  lineas.push("--- CARRILES DISPONIBLES ---");
  for (const c of eleccion.medidos) {
    const m = c.metricas;
    const directo = m.directo ? "DIRECTO" : "router";
    const lana = m.lana ? ` lana=${m.lana}` : "";
    lineas.push(
      `  ${c.enlace.id} (${c.enlace.tipo}${lana}) ${directo}: ` +
        `RTT=${m.rttMs !== null ? m.rttMs + "ms" : "sin medir"} ` +
        `caudal=${m.caudalKbps !== null ? m.caudalKbps + "kbps" : "sin medir"} ` +
        `pérdida=${m.perdidaPct !== null ? m.perdidaPct + "%" : "sin medir"} ` +
        `medidoEn=${new Date(m.medidoEn).toISOString()}`
    );
  }
  for (const nm of eleccion.noMedidos) {
    lineas.push(`  ${nm.enlace.id} (${nm.enlace.tipo}): NO MEDIDO - ${nm.motivo}`);
  }
  lineas.push("");

  lineas.push("--- ASIGNACIÓN DE FUNCIONES (plan del elector) ---");
  for (const funcion of ["video", "entrada", "ordenes", "telemetria"] as FuncionControl[]) {
    const id = eleccion.asignacion[funcion];
    const motivo = eleccion.motivos[funcion];
    lineas.push(`  ${funcion}: ${id ?? "NINGUNO"} — ${motivo}`);
  }
  lineas.push("");

  if (eleccion.fragmentacionVideo.length > 0) {
    lineas.push("--- FRAGMENTACIÓN DE VÍDEO ---");
    lineas.push(`  Principal: ${eleccion.principalVideo}`);
    lineas.push(`  Fragmentos por: ${eleccion.fragmentacionVideo.join(", ")}`);
    lineas.push("");
  }

  return lineas.join("\n");
}

/** Estado inicial vacío. */
export function estadoElectorInicial(): EstadoElector {
  return {
    ultimaEleccion: null,
    ultimaEvaluacion: 0,
    asignacionActual: { video: null, entrada: null, ordenes: null, telemetria: null },
  };
}

/** Actualiza el estado tras una elección aceptada. */
export function actualizarEstadoElector(estado: EstadoElector, eleccion: EleccionCarriles, ahora: number): void {
  estado.ultimaEleccion = eleccion;
  estado.ultimaEvaluacion = ahora;
  estado.asignacionActual = { ...eleccion.asignacion };
}