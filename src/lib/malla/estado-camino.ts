/**
 * estado-camino — cómo está cada tramo y qué nodos solo hacen de relevo (DSM1222J · 2026-12-22).
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 * Puro (sin red, sin DOM, sin reloj propio). Parte de las vías de `descubrirVias()` y su última medida.
 *
 * Los enlaces dan su ida y vuelta (`rttMs`) SIN decir cuándo la midieron: un valor puede llevar horas
 * ahí. Por eso `anotarMedidas` solo fecha una respuesta cuando el valor CAMBIA entre dos miradas; el
 * primer valor visto, o uno que no se mueve, no prueba que el otro lado siga ahí y queda en «dudoso».
 */

import type { ViaViva } from "@/lib/malla/conectores/tipos";

/** Una respuesta vale como «activo» durante menos de este tiempo. */
export const FRESCA_MS = 2 * 60_000;
/** Un tramo que ya no aparece se enseña como caído durante este tiempo y luego se olvida. */
export const OLVIDO_MS = 10 * 60_000;

export type EstadoTramo = "activo" | "dudoso" | "caido" | "sin-medir";

/** Lo último que se sabe de un tramo que se ha medido alguna vez. */
export interface MedidaTramo {
  /** Último valor visto (ms); null si la última mirada venía sin medida. */
  rttMs: number | null;
  /** Cuándo se vio llegar una medida nueva; null = hay medida, pero no se sabe de cuándo. */
  respondioEn: number | null;
  /** Última mirada en la que la vía aparecía. */
  vistaEn: number;
  /** La vía, para poder nombrarla si desaparece. */
  via: ViaViva;
}

export type MedidasCamino = Readonly<Record<string, MedidaTramo>>;

export interface TramoCamino {
  id: string;
  nombre: string;
  estado: EstadoTramo;
  /** Por qué está así, para la persona. */
  detalle: string;
  /** El nodo de este tramo no es destino de nada: solo pasa lo de otros. */
  soloRelevo: boolean;
  /** El camino hacia este aparato cruza un servidor TURN, que solo reenvía. */
  pasaPorTurn: boolean;
}

const medida = (x: unknown): number | null => (typeof x === "number" && Number.isFinite(x) && x >= 0 ? x : null);

/** Suma una mirada a lo que se sabía. No modifica `previas`. */
export function anotarMedidas(previas: MedidasCamino, vias: readonly ViaViva[], ahora: number): MedidasCamino {
  const out: Record<string, MedidaTramo> = {};
  for (const [id, m] of Object.entries(previas)) if (ahora - m.vistaEn <= OLVIDO_MS) out[id] = m;
  for (const via of vias) {
    const { id } = via.enlace;
    const rttMs = medida(via.enlace.rttMs);
    const antes = out[id];
    if (!antes && rttMs === null) continue; // nunca medido: no se anota nada
    const nueva = !!antes && rttMs !== null && rttMs !== antes.rttMs;
    out[id] = { rttMs, respondioEn: nueva ? ahora : (antes?.respondioEn ?? null), vistaEn: ahora, via };
  }
  return out;
}

function estadoDe(presente: boolean, abierto: boolean, m: MedidaTramo | undefined, ahora: number): Pick<TramoCamino, "estado" | "detalle"> {
  if (!m) return { estado: "sin-medir", detalle: abierto ? "Abierto, pero aún no ha respondido a ninguna medida." : "Cerrado y sin ninguna medida." };
  if (!presente) return { estado: "caido", detalle: "Respondía y ya no aparece." };
  if (!abierto) return { estado: "caido", detalle: "Respondía y ahora está cerrado." };
  if (m.respondioEn === null) return { estado: "dudoso", detalle: "Tiene una medida, pero no se sabe de cuándo es." };
  const hace = ahora - m.respondioEn;
  if (hace >= 0 && hace < FRESCA_MS) return { estado: "activo", detalle: "Respondió hace menos de 2 minutos." };
  return { estado: "dudoso", detalle: "No hay una respuesta nueva en los últimos 2 minutos." };
}

/** Estado de cada tramo: primero las vías que hay ahora y después las que respondían y ya no aparecen. */
export function estadoCamino(vias: readonly ViaViva[], medidas: MedidasCamino, ahora: number): TramoCamino[] {
  const presentes = new Set(vias.map((v) => v.enlace.id));
  const perdidas = Object.values(medidas).map((m) => m.via).filter((v) => !presentes.has(v.enlace.id));
  return [...vias, ...perdidas].map(({ enlace: e }) => ({
    id: e.id,
    nombre: e.etiqueta,
    ...estadoDe(presentes.has(e.id), e.abierto, medidas[e.id], ahora),
    // Otra neurona que además releva también es un destino, y la radio LoRa es una antena propia: no cuentan.
    soloRelevo: e.tipo === "rele",
    pasaPorTurn: e.ruta === "reenviado-turn",
  }));
}
