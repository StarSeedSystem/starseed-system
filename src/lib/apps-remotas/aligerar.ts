// (UNI1223A) La captura nativa llega en PNG (1-3 MB por fotograma de una ventana normal). Antes de mandarla
// por la malla se pasa a JPEG en el propio aparato, que pesa unas diez veces menos. Si el navegador no
// puede, va el PNG tal cual.
import type { FotogramaAnfitrion } from "./anfitrion";

const CALIDAD_JPEG = 0.72;

export function crearAligerador(): (f: FotogramaAnfitrion) => Promise<FotogramaAnfitrion> {
  let lienzo: HTMLCanvasElement | null = null;
  let anterior: { png: unknown; salida: FotogramaAnfitrion } | null = null;
  return async (f) => {
    if (typeof f.datos !== "string" || typeof document === "undefined") return f;
    // Ventana quieta: la misma captura da el mismo resultado, y quien envía no la repite.
    if (anterior?.png === f.datos) return anterior.salida;
    let salida: FotogramaAnfitrion = f;
    try {
      const img = new Image();
      img.src = `data:image/png;base64,${f.datos}`;
      await img.decode();
      lienzo ??= document.createElement("canvas");
      lienzo.width = f.ancho;
      lienzo.height = f.alto;
      const ctx = lienzo.getContext("2d");
      if (!ctx) return f;
      ctx.fillStyle = "#000";
      ctx.fillRect(0, 0, f.ancho, f.alto);
      ctx.drawImage(img, 0, 0, f.ancho, f.alto);
      const jpeg = lienzo.toDataURL("image/jpeg", CALIDAD_JPEG);
      if (jpeg.startsWith("data:image/jpeg")) salida = { ancho: f.ancho, alto: f.alto, datos: jpeg, bytes: jpeg.length };
    } catch {
      /* se manda el PNG */
    }
    anterior = { png: f.datos, salida };
    return salida;
  };
}
