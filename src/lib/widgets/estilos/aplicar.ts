/** Dónde se pone un estilo (EST1222B): en un widget, en todos los de su tipo o en todo el tablero. Puro. */
import type { SeleccionEstilos } from "@/lib/estilos/seleccion";

export type AlcanceEstilo = "este" | "tipo" | "todos";

/** Id que no es de ningún estilo: en un widget suelto quiere decir «el de siempre, aunque los demás cambien». */
export const DE_SIEMPRE = "siempre";

/** La nueva parte `widgets` de la selección. `id: null` = volver al diseño de siempre. */
export function seleccionCon(s: SeleccionEstilos | undefined, alcance: Exclude<AlcanceEstilo, "este">, tipo: string, id: string | null): NonNullable<SeleccionEstilos["widgets"]> {
  if (alcance === "todos") return id ? { porDefecto: id } : {};
  const { [tipo]: _antes, ...resto } = s?.widgets?.porTipo ?? {};
  // Con un estilo general puesto, quitar el del tipo no basta: hay que decir que este tipo va sin estilo.
  const valor = id ?? (s?.widgets?.porDefecto ? DE_SIEMPRE : null);
  const porTipo = valor ? { ...resto, [tipo]: valor } : resto;
  return { ...(s?.widgets?.porDefecto ? { porDefecto: s.widgets.porDefecto } : {}), ...(Object.keys(porTipo).length ? { porTipo } : {}) };
}

/** Astraura (o cualquiera fuera del tablero) pide un estilo; lo atiende el proveedor de apariencia, con su deshacer. */
export const EVENTO_APLICAR_ESTILO = "starseed:aplicar-estilo-widget";
export interface DetalleAplicarEstilo { alcance: Exclude<AlcanceEstilo, "este">; tipo: string; id: string | null }

export function leerDetalleEstilo(v: unknown): DetalleAplicarEstilo | null {
  const d = v as Partial<DetalleAplicarEstilo> | null | undefined;
  if (!d || (d.alcance !== "tipo" && d.alcance !== "todos")) return null;
  if (d.id !== null && typeof d.id !== "string") return null;
  if (d.alcance === "tipo" && !/^[A-Z][A-Z0-9_]+$/.test(d.tipo ?? "")) return null;
  return { alcance: d.alcance, tipo: d.tipo ?? "", id: d.id ?? null };
}
