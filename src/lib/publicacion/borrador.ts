/**
 * Borrador de publicación con una imagen: abre el Lienzo de Creación (`/publish?attach=…`) con ella adjunta.
 * No publica nada: la persona revisa y decide.
 */
export interface ImagenParaBorrador { url: string; titulo: string; atribucion: string }
export type ResultadoBorrador = { ok: true } | { ok: false; motivo: string };

/** Ruta del compositor. `/publish` descodifica dos veces, así que se codifica dos (un %22 de la URL rompería el JSON). */
export function rutaBorrador({ url, titulo, atribucion }: ImagenParaBorrador): string {
  const json = JSON.stringify({ title: `${titulo} · ${atribucion}`, url, note: titulo });
  return `/publish?attach=${encodeURIComponent(encodeURIComponent(json))}`;
}

export async function borradorPublicacion(imagen: ImagenParaBorrador): Promise<ResultadoBorrador> {
  if (!/^https:/i.test(imagen.url)) {
    return { ok: false, motivo: "Esta imagen vive solo en tu aparato y aún no tiene enlace: descárgala con «Ver el archivo» y adjúntala en Publicar." };
  }
  if (typeof window === "undefined") return { ok: false, motivo: "El borrador se abre desde el navegador." };
  return window.open(rutaBorrador(imagen), "_blank")
    ? { ok: true }
    : { ok: false, motivo: "El navegador bloqueó la pestaña del borrador: permite las ventanas emergentes para este sitio." };
}
