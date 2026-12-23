/**
 * Piezas propias que viajan dentro de un tema completo (PRE1222).
 *
 * Un tema guarda IDS de estilos. Los de serie están en todos los aparatos; los que la persona creó o instaló no, así
 * que cada área registra aquí cómo empaquetar los suyos y cómo instalarlos. `instalar` valida con el saneador de su
 * área: lo que llega viene de otra persona.
 */
import type { SeleccionEstilos } from "./seleccion";

export type AreaPieza = "widgets" | "menus" | "material";
export const AREAS_PIEZA: readonly AreaPieza[] = ["widgets", "menus", "material"];
export const MAX_PIEZAS = 40;

export interface AreaDePiezas {
  /** Definiciones de los ids que NO son de serie. */
  empaquetar: (ids: string[]) => unknown[];
  /** Valida y guarda; devuelve cuántas instaló. */
  instalar: (piezas: unknown[]) => number;
}

export type PiezasTema = Partial<Record<AreaPieza, unknown[]>>;

const areas = new Map<AreaPieza, AreaDePiezas>();

export function registrarPieza(area: AreaPieza, a: AreaDePiezas): void {
  areas.set(area, a);
}

function idsDe(estilos: SeleccionEstilos, area: AreaPieza): string[] {
  const ids = area === "widgets"
    ? [estilos.widgets?.porDefecto, ...Object.values(estilos.widgets?.porTipo ?? {})]
    : area === "menus"
      ? [estilos.menus?.todos, ...Object.values(estilos.menus?.porOrilla ?? {})]
      : [estilos.material];
  return [...new Set(ids.filter((x): x is string => !!x))];
}

export function empaquetarPiezas(estilos: SeleccionEstilos): PiezasTema {
  const r: PiezasTema = {};
  for (const [area, a] of areas) {
    const piezas = a.empaquetar(idsDe(estilos, area)).slice(0, MAX_PIEZAS);
    if (piezas.length) r[area] = piezas;
  }
  return r;
}

export function instalarPiezas(piezas: PiezasTema | undefined): void {
  for (const [area, a] of areas) {
    const lista = piezas?.[area];
    if (lista?.length) a.instalar(lista.slice(0, MAX_PIEZAS));
  }
}
