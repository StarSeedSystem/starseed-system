import { getSaved, saveResource } from "./library-store";

/**
 * Guarda un recurso en la Biblioteca y devuelve el id con el que quedó (el que ya tenía, si estaba).
 * Falla si no quedó guardado (sin espacio o sin almacén en este aparato).
 */
export async function guardarEnBiblioteca(resource: {
  kind: string;
  title: string;
  url?: string;
  origin?: string;
}): Promise<{ id: string }> {
  saveResource(resource);
  const igual = (a?: string, b?: string) => (a ?? "").trim().toLowerCase() === (b ?? "").trim().toLowerCase();
  const guardado = getSaved().find((x) => igual(x.url, resource.url) && igual(x.title, resource.title));
  if (!guardado) throw new Error("la Biblioteca de este aparato no pudo guardarlo (puede que no quede espacio)");
  return { id: guardado.id };
}
