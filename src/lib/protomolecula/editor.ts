/**
 * Protomolécula · Editor de imágenes.
 * Convierte URLs de imágenes en moléculas editables.
 */
import type { Molecula } from "./tipos";
import { almacenNavegador, cargarMolecula, guardarMolecula } from "./almacen-moleculas";
import { PROTO_ORB_ABRIR_EVENT } from "./orbe-bus";
import { ID_EDITOR_IMAGENES, esUrlDeImagen } from "./atomos/editor-imagenes";

/**
 * Crea una molécula para editar una imagen.
 * @param url La URL de la imagen.
 * @param ahora Tiempo actual.
 * @returns La molécula creada.
 */
export function moleculaDesdeImagen(url: string, ahora: number): Molecula {
  if (!esUrlDeImagen(url)) throw new Error("URL inválida");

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
        herramientaId: ID_EDITOR_IMAGENES,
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

export type AperturaEditor = { ok: true } | { ok: false; motivo: string };

export const abrirEnProtomolecula = {
  /**
   * Abre la imagen como molécula: la orbe si está encendida (lo atiende con `preventDefault`) y, si no, la
   * página `/protomolecula` en otra pestaña (así no se pierde el chat). La misma imagen conserva sus ajustes.
   */
  abrirProtomoleculaEditor: async (url: string): Promise<AperturaEditor> => {
    try {
      if (typeof window === "undefined") return { ok: false, motivo: "La Protomolécula se abre desde el navegador." };
      const molecula = moleculaDesdeImagen(url, Date.now());
      const almacen = almacenNavegador();
      if (almacen && !cargarMolecula(almacen, molecula.id) && !guardarMolecula(almacen, molecula)) {
        return { ok: false, motivo: "La imagen es demasiado grande para guardarla dentro de una molécula, o este aparato no tiene sitio: descárgala y ábrela desde un enlace." };
      }
      const atendido = !window.dispatchEvent(
        new CustomEvent(PROTO_ORB_ABRIR_EVENT, { detail: { molecula: molecula.id }, cancelable: true })
      );
      if (atendido) return { ok: true };
      return window.open(`/protomolecula?molecula=${encodeURIComponent(molecula.id)}`, "_blank")
        ? { ok: true }
        : { ok: false, motivo: "El navegador bloqueó la pestaña de la Protomolécula: permite las ventanas emergentes o enciende su orbe." };
    } catch (e) {
      return { ok: false, motivo: `No pude abrir la Protomolécula: ${e instanceof Error ? e.message : "error"}` };
    }
  },
};
