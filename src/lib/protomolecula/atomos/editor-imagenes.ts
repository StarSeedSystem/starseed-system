/**
 * Protomolécula · Átomo «Editor de imagen» (IMG1011C). Muestra la imagen de su capa y la ajusta con los
 * controles de la molécula (panel, voz, mandos). No destructivo: los ajustes viven en la molécula y el
 * archivo original no cambia. Módulo PURO.
 */
import type { DefinicionAtomo } from "../registro-atomos";

/** Id de la herramienta y de su vista (el mismo). */
export const ID_EDITOR_IMAGENES = "editor-imagenes";

/** Solo https, blob o data:image: lo demás no se pinta ni se guarda. */
export const esUrlDeImagen = (url: string): boolean => /^(https:|blob:|data:image\/)/i.test(url);

const porcentaje = (id: string, nombre: string, max: number, sinonimos: string[]) =>
  ({ id, nombre, tipo: "entero" as const, min: 0, max, paso: 1, defecto: 100, sinonimos });

export const EDITOR_IMAGENES: DefinicionAtomo = {
  herramientaId: ID_EDITOR_IMAGENES,
  nombre: "Editor de imagen",
  categoria: "imagen",
  integracion: "libreria-js",
  control: "total",
  parametros: [
    porcentaje("brillo", "Brillo (%)", 200, ["brillo", "luz"]),
    porcentaje("contraste", "Contraste (%)", 200, ["contraste"]),
    porcentaje("saturacion", "Saturación (%)", 200, ["saturación", "color"]),
    { id: "giro", nombre: "Giro (grados)", tipo: "entero", min: 0, max: 360, paso: 1, defecto: 0, sinonimos: ["giro", "girar", "rotar"] },
  ],
  entradas: ["image/png"],
  salidas: [],
  vista: { tipo: "componente", id: ID_EDITOR_IMAGENES },
};

/** Estilo CSS de unos valores; lo que falte o no sea un número va al valor por defecto, y todo se acota. */
export function estiloDeImagen(valores: Record<string, unknown>): { filter: string; transform: string } {
  const v = (id: string): number => {
    const p = EDITOR_IMAGENES.parametros.find((x) => x.id === id)!;
    const n = valores[id];
    return typeof n === "number" && Number.isFinite(n) ? Math.min(p.max!, Math.max(p.min!, n)) : (p.defecto as number);
  };
  return {
    filter: `brightness(${v("brillo")}%) contrast(${v("contraste")}%) saturate(${v("saturacion")}%)`,
    transform: `rotate(${v("giro")}deg)`,
  };
}
