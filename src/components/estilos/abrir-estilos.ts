/** Abrir la ventana «Estilos» desde cualquier sitio (EST1222B). La atiende `MontajeEstilos`, que la carga a demanda. */
export type PestanaEstilos = "iconos" | "menus" | "transparencia" | "tonos";
export const EVENTO_ABRIR_ESTILOS = "starseed:estilos-abrir";
export function abrirEstilos(pestana: PestanaEstilos = "menus"): void {
  window.dispatchEvent(new CustomEvent(EVENTO_ABRIR_ESTILOS, { detail: { pestana } }));
}
