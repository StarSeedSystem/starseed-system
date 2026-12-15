/**
 * Protomolécula · Editor de imágenes.
 * Convierte URLs de imágenes en moléculas editables.
 */
import type { Molecula } from "./tipos";
import { almacenNavegador, guardarMolecula } from "./almacen-moleculas";
import { PROTO_ORB_ABRIR_EVENT } from "./orbe-bus";

/**
 * Crea una molécula para editar una imagen.
 * @param url La URL de la imagen.
 * @param ahora Tiempo actual.
 * @returns La molécula creada.
 */
export function moleculaDesdeImagen(url: string, ahora: number): Molecula {
  const esValida = url.startsWith("https:") || url.startsWith("blob:") || url.startsWith("data:image/");
  if (!esValida) throw new Error("URL inválida");

  const hash = Array.from(new TextEncoder().encode(url)).reduce((h, b) => ((h << 5) - h + b) | 0, 0);
  const id = `img-${hash.toString(16)}`;

  return {
    id,
    titulo: "Imagen",
    ambito: "personal",
    capas: [
      {
        id: `${id}-capa`,
        tipo: "lienzo2d",
        titulo: "Imagen",
        formato: "image/png",
        referencia: { tipo: "imagen", id: url },
        orden: 0,
        visible: true,
        bloqueada: false,
      },
    ],
    atomos: [
      {
        id: `${id}-atomo`,
        herramientaId: "editor-imagenes",
        capaId: `${id}-capa`,
        titulo: "Editor de imágenes",
        estado: "activo",
      },
    ],
    valores: {},
    version: 1,
    creadaEn: ahora,
    actualizadaEn: ahora,
  };
}

export const abrirEnProtomolecula = {
  abrirProtomoleculaEditor: async (url: string): Promise<void> => {
    try {
      const ahora = Date.now();
      const molecula = moleculaDesdeImagen(url, ahora);
      const almacen = almacenNavegador();
      if (almacen) {
        guardarMolecula(almacen, molecula);
      }
      if (typeof window !== "undefined") {
        window.dispatchEvent(
          new CustomEvent(PROTO_ORB_ABRIR_EVENT, { detail: { molecula: molecula.id } })
        );
      }
    } catch (e) {
      console.error("Error al abrir en Protomolécula:", e);
    }
  },
};
