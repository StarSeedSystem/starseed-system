/**
 * relevo/ruta — coste de un camino y elección con histéresis (REL1111I · 2026-11-11).
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 * Contrato: `architecture/red-sin-dependencias.md` §14.2. Módulo PURO.
 *
 * Métrica: milisegundos que tarda en cruzar un trozo de referencia (`BYTES_REFERENCIA`, el trozo de archivo por relevo)
 * cada tramo = ida y vuelta medida + tiempo de serialización a la capacidad medida; el camino suma sus tramos más un
 * coste fijo por relevo (`COSTE_RELEVO_MS`: la cola y el reenvío de la neurona de en medio). Sin medida se usa el valor de
 * diseño del carril (como `conectores/fichas.ts`): nada se inventa por encima de eso y la interfaz dice «sin medir».
 *
 * LAB1220C · una candidata puede ser una CADENA de relevos (`cadena`, en orden): cuesta sus tramos más un
 * `COSTE_RELEVO_MS` por cada relevo, y su identidad (para la histéresis y los vetos) es la cadena entera (`claveRuta`):
 * dos cadenas que empiezan por la misma vecina son rutas distintas.
 *
 * Reglas de elección (en este orden):
 *   1 · un carril DIRECTO con el destino gana siempre (con directo no se relevea: lo que funciona hoy no cambia);
 *   2 · se descartan los relevos vetados (dijeron que no, o no llegó el acuse por ellos hace poco);
 *   3 · si la ruta actual sigue siendo posible, solo se cambia por otra que cueste un `HISTERESIS` menos (25 %, como los
 *       carriles de Wi‑Fi de MLL1111C): dos relevos parecidos no se alternan con cada medida;
 *   4 · si la actual ya no es posible, la mejor que quede.
 *
 * PUE0101A · entre relevos se compara el coste por el peso de estabilidad del primero (`peso`, `relevo/estabilidad.ts`): con
 * costes parecidos gana el puente que menos se corta. `costeMs` sigue siendo el tiempo de verdad, sin el peso.
 * Nunca lanza.
 */

export const BYTES_REFERENCIA = 24 * 1024;
export const COSTE_RELEVO_MS = 25;
export const HISTERESIS = 0.25;

/** Valores de diseño por carril (sin medida). */
const DISENO: Record<string, { kbps: number; rttMs: number }> = {
  ble: { kbps: 150, rttMs: 90 },
  nativo: { kbps: 20_000, rttMs: 8 },
  local: { kbps: 20_000, rttMs: 10 },
  cuenta: { kbps: 5_000, rttMs: 60 },
};

export interface TramoMedido {
  carril: string;
  kbps: number | null;
  rttMs: number | null;
}

export function costeTramo(t: TramoMedido): number {
  const d = DISENO[t.carril] ?? { kbps: 500, rttMs: 100 };
  const kbps = typeof t.kbps === "number" && t.kbps > 0 ? t.kbps : d.kbps;
  const rtt = typeof t.rttMs === "number" && t.rttMs >= 0 ? t.rttMs : d.rttMs;
  return rtt + (BYTES_REFERENCIA * 8) / kbps;
}

export interface RutaCandidata {
  /** null = directo. Con cadena, el primer relevo. */
  relevo: string | null;
  /** LAB1220C · relevos en orden (sin el origen ni el destino). Sin ella: `[relevo]` o directo. */
  cadena?: string[];
  tramos: TramoMedido[];
  /** PUE0101A · estabilidad del primer relevo: 1 = no se corta; más = peor. Sin ella, 1. */
  peso?: number;
}

/** LAB1220C · relevos de una ruta en orden ([] = directo). */
export function cadenaDe(r: { relevo: string | null; cadena?: readonly string[] }): string[] {
  if (r.cadena?.length) return [...r.cadena];
  return r.relevo ? [r.relevo] : [];
}

/** LAB1220C · identidad de una ruta: «B», «B>C»… (null = directo). Con un solo relevo es su id, como en fase 1. */
export function claveRuta(r: { relevo: string | null; cadena?: readonly string[] }): string | null {
  const c = cadenaDe(r);
  return c.length ? c.join(">") : null;
}

export interface RutaElegida extends RutaCandidata {
  costeMs: number;
}

export function costeRuta(r: RutaCandidata): number {
  return r.tramos.reduce((s, t) => s + costeTramo(t), 0) + cadenaDe(r).length * COSTE_RELEVO_MS;
}

/** PUE0101A · con lo que se ordenan los relevos: coste por estabilidad. */
export function puntosRuta(r: RutaCandidata): number {
  return costeRuta(r) * Math.max(1, r.peso ?? 1);
}

export type MotivoRuta = "directo" | "inicial" | "mejor" | "caida" | "vetada" | "se-mantiene" | "sin-ruta";

export interface DecisionRuta {
  ruta: RutaElegida | null;
  motivo: MotivoRuta;
  /** ¿Es distinta de la anterior? */
  cambia: boolean;
}

/**
 * Elige la ruta. `actual` es la que se usaba (o null); `vetados` son rutas que no se deben usar ahora, por su clave
 * (`claveRuta`: el id del relevo o la cadena «B>C»).
 */
export function elegirRuta(
  candidatas: readonly RutaCandidata[],
  actual: { relevo: string | null; cadena?: readonly string[] } | null,
  vetados: ReadonlySet<string> = new Set(),
): DecisionRuta {
  const con = candidatas.map((c) => ({ ...c, costeMs: costeRuta(c), puntos: puntosRuta(c), clave: claveRuta(c) }));
  const directa = con.filter((c) => c.clave === null).sort((a, b) => a.costeMs - b.costeMs)[0];
  const claveActual = actual ? claveRuta(actual) : undefined;
  const limpia = (c: (typeof con)[number] | undefined): RutaElegida | null => {
    if (!c) return null;
    const { clave: _clave, puntos: _puntos, ...r } = c;
    void _clave;
    void _puntos;
    return r;
  };
  if (directa) return { ruta: limpia(directa), motivo: actual && claveActual === null ? "se-mantiene" : "directo", cambia: !actual || claveActual !== null };
  const validas = con
    .filter((c) => c.clave !== null && !vetados.has(c.clave))
    .sort((a, b) => a.puntos - b.puntos || cadenaDe(a).length - cadenaDe(b).length || String(a.clave).localeCompare(String(b.clave)));
  const mejor = validas[0];
  if (!mejor) return { ruta: null, motivo: "sin-ruta", cambia: !!actual };
  if (!actual) return { ruta: limpia(mejor), motivo: "inicial", cambia: true };
  const sigue = validas.find((c) => c.clave === claveActual);
  if (sigue) {
    if (mejor.clave !== sigue.clave && mejor.puntos < sigue.puntos * (1 - HISTERESIS)) return { ruta: limpia(mejor), motivo: "mejor", cambia: true };
    return { ruta: limpia(sigue), motivo: "se-mantiene", cambia: false };
  }
  const vetada = claveActual !== null && claveActual !== undefined && vetados.has(claveActual) && con.some((c) => c.clave === claveActual);
  return { ruta: limpia(mejor), motivo: vetada ? "vetada" : "caida", cambia: true };
}
