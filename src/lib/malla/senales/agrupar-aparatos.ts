/**
 * agrupar-aparatos — una entrada por aparato en Señales, con criterio REAL, y lo viejo apartado (SEN1220R · 2026-12-21).
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 * La agrupación por antenas vive en `src/lib/network/agrupar-por-aparato.ts` (RAD1129: misma neurona, mismo id de
 * sync, misma IP, mismo enlace). Lo que faltaba para que la lista de la Mac no enseñara cuatro «MaggaBook · macOS»:
 *
 *   · `mismoAparatoPorHuella` — qué filas del registro de neuronas son el MISMO aparato físico: certeza «mismo» de la
 *     huella (`neurons/huella.ts`) CON el mismo nombre de máquina, o un alias de fusión (`fusion-alias.ts`). Lo que solo
 *     se parece por hardware queda como candidato (`clasificarMismoAparato`), sin fundir (1221). El
 *     resultado viaja en `starseed.mismoAparato` y la agrupación lo usa como clave `neurona:<id>`. Nunca por el nombre.
 *   · `separarVisibles` — lo no oído hace más de un día (y sin estar en línea) se oculta por defecto; un control lo
 *     enseña. Lo que no tiene fecha no se esconde: no se puede afirmar que sea viejo.
 *   · `medidasDeGrupo` — las medidas reales de las antenas de un aparato (ubicación compartida, enlace directo, RSSI, distancia RF, ida y vuelta,
 *     saltos de la malla o del relevo) para `posiciones-radar.ts`.
 *
 * Puro: sin React, sin red, sin `node:*`.
 */

import type { AntennaKind, DetectedSignal } from "@/ai/astraura/mesh/signals";
import { compararHuellas, esFichaVacia, maquinaUtil, type NeuronaHuella } from "@/lib/neurons/huella";
import { destinoDeAlias, type RegistroFusiones } from "@/lib/neurons/fusion-alias";
import type { GrupoAparato } from "@/lib/network/agrupar-por-aparato";
import type { EnlaceMedido } from "@/lib/senales/geo/enlaces-medidos";
import type { AnuncioPosicion } from "@/lib/senales/geo/modelo-geo";
import type { EnlaceMapa } from "@/lib/senales/tipos-vivo";
import { colocarEnRadar, estimarPosicion, type Colocacion, type Coordenada, type EnlaceLocalMedio, type Lienzo, type MedidasAparato, type TipoRadio } from "./posiciones-radar";

export const UN_DIA_MS = 24 * 60 * 60_000;

/** Resultado de comparar las filas del registro: lo que se funde y lo que solo se parece. */
export interface MismoAparatoClasificado {
  /** Neurona → todas las neuronas que SON el mismo aparato (ella incluida, ordenadas). Solo las que tienen compañeras. */
  fundidos: Map<string, string[]>;
  /**
   * Neurona → otras neuronas que se le parecen por hardware («mismo» o «probable») sin nombre de máquina que lo
   * confirme ni alias de fusión. NO se funden: dos aparatos del mismo modelo tienen la misma huella de hardware.
   */
  candidatos: Map<string, string[]>;
}

/**
 * (1221) Qué filas son el mismo aparato y cuáles solo se parecen. Se funden SOLO:
 *   · con certeza «mismo» Y el mismo nombre de máquina útil (no genérico) en las dos fichas, o
 *   · con un alias de fusión explícito (la persona las fundió en Neuronas).
 * Lo «probable», o lo «mismo» solo por hardware (dos iPhone idénticos de la misma cuenta), queda separado y se
 * apunta como candidato. Nunca por el nombre visible.
 */
export function clasificarMismoAparato(neuronas: readonly NeuronaHuella[], alias: RegistroFusiones["alias"] | null | undefined): MismoAparatoClasificado {
  const juntos = new Map<string, Set<string>>();
  const unir = (ids: string[]) => {
    const todos = new Set<string>(ids);
    for (const id of ids) for (const x of juntos.get(id) ?? []) todos.add(x);
    for (const id of todos) juntos.set(id, todos);
  };
  const parecidas: [string, string][] = [];
  const llenas = neuronas.filter((n) => n?.id && !esFichaVacia(n));
  for (let i = 0; i < llenas.length; i++) {
    for (let j = i + 1; j < llenas.length; j++) {
      const a = llenas[i];
      const b = llenas[j];
      let parecido: string;
      try {
        parecido = compararHuellas(a, b).parecido;
      } catch {
        continue; // una ficha rara no tumba la lista
      }
      if (parecido !== "mismo" && parecido !== "probable") continue;
      const ma = a.capabilities?.maquina;
      const mb = b.capabilities?.maquina;
      if (parecido === "mismo" && maquinaUtil(ma) && maquinaUtil(mb) && ma === mb) unir([a.id, b.id]);
      else parecidas.push([a.id, b.id]);
    }
  }
  for (const n of neuronas) {
    if (!n?.id) continue;
    const destino = destinoDeAlias(n.id, alias ?? {});
    if (destino && destino !== n.id) unir([n.id, destino]);
  }
  const fundidos = new Map<string, string[]>();
  for (const [id, s] of juntos) if (s.size > 1) fundidos.set(id, Array.from(s).sort());
  const cand = new Map<string, Set<string>>();
  for (const [a, b] of parecidas) {
    if (juntos.get(a)?.has(b)) continue; // ya fundidas por otra vía
    if (!cand.has(a)) cand.set(a, new Set());
    if (!cand.has(b)) cand.set(b, new Set());
    cand.get(a)!.add(b);
    cand.get(b)!.add(a);
  }
  const candidatos = new Map<string, string[]>();
  for (const [id, s] of cand) candidatos.set(id, Array.from(s).sort());
  return { fundidos, candidatos };
}

/**
 * Neurona → todas las neuronas que son el mismo aparato (ella incluida, ordenadas). Solo aparecen las que tienen
 * compañeras: una neurona sola no está en el mapa. Ver `clasificarMismoAparato` para el criterio.
 */
export function mismoAparatoPorHuella(neuronas: readonly NeuronaHuella[], alias: RegistroFusiones["alias"] | null | undefined): Map<string, string[]> {
  return clasificarMismoAparato(neuronas, alias).fundidos;
}

export interface OpcionesVisibles {
  ahora: number;
  /** Enseñar también lo desconectado hace más de `umbralMs`. */
  verDesconectados?: boolean;
  umbralMs?: number;
}

/** ¿Este aparato lleva más del umbral sin oírse y no está en línea? */
export function esViejo(g: GrupoAparato, ahora: number, umbralMs = UN_DIA_MS): boolean {
  if (g.esYo) return false;
  if (g.estado === "activa" || g.estado === "segundo-plano" || g.estado === "en-linea") return false;
  if (g.ultimaVez == null || !Number.isFinite(g.ultimaVez)) return false;
  return ahora - g.ultimaVez > umbralMs;
}

/** Separa lo que se ve por defecto de lo desconectado hace más de un día. «Tú» siempre se ve. */
export function separarVisibles(grupos: readonly GrupoAparato[], o: OpcionesVisibles): { visibles: GrupoAparato[]; ocultas: GrupoAparato[] } {
  const visibles: GrupoAparato[] = [];
  const ocultas: GrupoAparato[] = [];
  for (const g of grupos) {
    if (esViejo(g, o.ahora, o.umbralMs)) {
      ocultas.push(g);
      if (o.verDesconectados) visibles.push(g);
    } else visibles.push(g);
  }
  return { visibles, ocultas };
}

/* ── Medidas reales de un aparato ───────────────────────────────────────────── */

export function tipoRadioDe(s: Pick<DetectedSignal, "antenna" | "id">): TipoRadio {
  const a: AntennaKind = s.antenna;
  if (a === "ble") return "ble";
  if (a === "lora") return "lora";
  if (a === "ip" || s.id.includes("lan:")) return "wifi";
  return "otro";
}

function metrica(s: DetectedSignal, etiquetas: readonly string[]): string | null {
  for (const e of etiquetas) {
    const m = s.metrics.find((x) => x.label === e)?.value;
    if (m != null) return m;
  }
  return null;
}

function numero(texto: string | null, unidad?: RegExp): number | null {
  if (!texto) return null;
  if (unidad && !unidad.test(texto)) return null;
  const m = texto.replace(",", ".").match(/[-−]?\d+(?:\.\d+)?/);
  if (!m) return null;
  const n = Number(m[0].replace("−", "-"));
  return Number.isFinite(n) ? n : null;
}

function neuronasDe(g: GrupoAparato): string[] {
  const ids = new Set<string>();
  for (const c of g.claves) if (c.startsWith("neurona:")) ids.add(c.slice("neurona:".length));
  return Array.from(ids);
}

export interface ContextoMedidas {
  /** Enlace en vivo por id de señal (`vivo.enlaces`): su latencia medida. */
  enlaces?: ReadonlyMap<string, Pick<EnlaceMapa, "latenciaMs"> & Partial<Pick<EnlaceMapa, "clase" | "claseRuta">>>;
  /** Neurona → neurona por la que se llega por relevo (`estadoRelevo().destinos`); null = directo. */
  relevos?: ReadonlyMap<string, string | null>;
  /** Neurona → dónde dice estar (canal privado de posición de la cuenta). */
  posiciones?: Readonly<Record<string, AnuncioPosicion>>;
  /** Enlaces Bluetooth y de red local abiertos ahora con otras neuronas (`leerEnlacesMedidosReales`). */
  enlacesDirectos?: readonly Pick<EnlaceMedido, "neurona" | "medio" | "rttMs">[];
  /** Tu coordenada y cuándo se midió. */
  miGps?: (Coordenada & { t?: number }) | null;
  /** Para la edad de las coordenadas; sin ella se dan por recientes. */
  ahora?: number;
}

/** ¿Esta señal es un enlace directo por la misma red local? (Un par por internet no lo es.) */
function porRedLocal(s: DetectedSignal, ctx: ContextoMedidas): boolean {
  if (s.id.startsWith("lan:")) return true;
  const e = ctx.enlaces?.get(s.id);
  if (e) return e.clase === "p2p-red-local" || (e.clase === "directo-sin-internet" && e.claseRuta === "misma-red-local");
  return false;
}

/** Las medidas reales de un aparato a partir de sus antenas. Lo que no se midió queda fuera (no se inventa). */
export function medidasDeGrupo(g: GrupoAparato, ctx: ContextoMedidas = {}): MedidasAparato {
  const directas = g.antenas.filter((a) => !a.oidaPorOtra).map((a) => a.senal);
  const todas = g.antenas.map((a) => a.senal);
  const m: MedidasAparato = { id: g.id, tipoRadio: directas[0] ? tipoRadioDe(directas[0]) : "otro" };

  const gps = directas.find((s) => s.placement.mode === "gps" && s.placement.distanceM != null);
  if (gps) m.gpsCalculado = { distanciaM: gps.placement.distanceM!, angulo: gps.placement.angleRad, precisionM: gps.placement.accuracyM };

  for (const s of directas) {
    const rssi = numero(metrica(s, ["RSSI"]), /dbm/i);
    if (rssi != null) {
      m.rssiDbm = rssi;
      m.tipoRadio = tipoRadioDe(s);
      break;
    }
  }
  if (m.rssiDbm == null) {
    const rf = directas.find((s) => s.placement.mode === "rf" && s.placement.distanceM != null);
    if (rf) {
      m.distanciaRfM = rf.placement.distanceM;
      m.incertidumbreRfM = rf.placement.accuracyM;
      m.tipoRadio = tipoRadioDe(rf);
    }
  }

  const rtts: number[] = [];
  for (const s of directas) {
    const r = numero(metrica(s, ["RTT", "Latencia"]), /ms/);
    if (r != null && r > 0) rtts.push(r);
    const e = ctx.enlaces?.get(s.id)?.latenciaMs;
    if (typeof e === "number" && Number.isFinite(e) && e > 0) rtts.push(e);
  }
  const mias = neuronasDe(g);
  let medio: EnlaceLocalMedio | null = directas.some((s) => porRedLocal(s, ctx)) ? "wifi" : null;
  for (const e of ctx.enlacesDirectos ?? []) {
    if (!mias.includes(e.neurona)) continue;
    if (e.medio === "ble") medio = "ble";
    else medio ??= "wifi";
    if (typeof e.rttMs === "number" && Number.isFinite(e.rttMs) && e.rttMs > 0) rtts.push(e.rttMs);
  }
  if (medio) m.enlaceLocal = medio;
  // Un aparato puede tener varias filas de neurona: vale la coordenada medida más tarde.
  let pos: AnuncioPosicion | null = null;
  for (const n of mias) {
    const p = ctx.posiciones?.[n];
    if (p && (!pos || p.t > pos.t)) pos = p;
  }
  if (pos) {
    m.gps = { lat: pos.lat, lon: pos.lon, precisionM: pos.precisionM ?? null };
    if (ctx.ahora != null) m.gpsEdadMs = Math.max(0, ctx.ahora - Math.min(pos.t, ctx.miGps?.t ?? pos.t));
  }
  if (rtts.length) m.rttMs = Math.min(...rtts);

  const saltos: number[] = [];
  for (const s of todas) {
    const h = numero(metrica(s, ["Saltos"]));
    if (h != null && h >= 0) saltos.push(h + (s.id.startsWith("remoto:") ? 1 : 0));
    else if (s.id.startsWith("remoto:")) saltos.push(1);
  }
  for (const n of mias) {
    if (!ctx.relevos?.has(n)) continue;
    saltos.push(ctx.relevos.get(n) ? 2 : 1);
  }
  if (saltos.length) m.saltos = Math.min(...saltos);
  return m;
}

/* ── Del aparato al lienzo ──────────────────────────────────────────────────── */

/** Lienzo cuadrado de referencia (sin medir el recuadro todavía: servidor, pruebas). */
export const LIENZO_POR_DEFECTO: Lienzo = { ancho: 1000, alto: 1000 };

/**
 * Cada aparato (menos «Tú», que es el centro) en el radar: sus medidas reales → posición estimada → lienzo sin
 * encimar. Los ids de las posiciones son los del grupo (`grupo:<clave>`).
 */
export function colocarAparatos(
  grupos: readonly GrupoAparato[],
  lienzo: Lienzo = LIENZO_POR_DEFECTO,
  ctx: ContextoMedidas = {},
): Colocacion {
  const entrada = grupos
    .filter((g) => !g.esYo)
    .map((g) => ({ ...estimarPosicion(medidasDeGrupo(g, ctx), { gps: ctx.miGps ?? null }), etiqueta: g.nombre }));
  return colocarEnRadar(entrada, lienzo);
}
