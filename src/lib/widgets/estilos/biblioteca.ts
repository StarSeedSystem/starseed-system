/**
 * Biblioteca y Librería para los estilos de widget (EST1222B). Usa las vías que ya existen, igual que
 * los iconos del dock: `saveItem` para la Biblioteca de la persona y el catálogo público con la
 * categoría `estilos-widget` para la Librería. Todo lo leído pasa por `leerPaqueteEstilo`.
 */
import { listLibrary, readLibrarySnapshot, saveItem, type EntityRef, type SavedItem } from "@/lib/library/entity-library";
import { listPublicItems } from "@/lib/library/public-catalog";
import type { EstiloWidget } from "./modelo";
import { empaquetarEstilo, ETIQUETA_ESTILO, leerPaqueteEstilo, MIME_ESTILO, nombreArchivoEstilo } from "./paquete";

export const CATEGORIA_ESTILOS = "estilos-widget" as const;

export interface ElementoEstilo { id: string; origen: "biblioteca" | "libreria"; estilo: EstiloWidget; fecha?: string }
export interface ListaEstilos { elementos: ElementoEstilo[]; descartados: number; soloLocal?: boolean }

export type GuardadoBiblioteca = { ok: true; item: SavedItem } | { ok: false; motivo: string };

export async function guardarEnBiblioteca(ref: EntityRef, estilo: EstiloWidget): Promise<GuardadoBiblioteca> {
  const content = empaquetarEstilo(estilo);
  const title = nombreArchivoEstilo(estilo.nombre);
  const tags = [ETIQUETA_ESTILO, "widget", ...estilo.etiquetas.slice(0, 4)];
  try {
    const r = await saveItem(ref, {
      type: "file", refId: `estilo-${estilo.id}-${Date.now().toString(36)}`, title, mime: MIME_ESTILO, language: "json", content, tags,
      description: estilo.caracter || "Estilo de widget de StarSeed",
    }, null);
    if (!r.ok) return { ok: false, motivo: "No se pudo guardar en tu Biblioteca." };
    return { ok: true, item: { id: r.id, type: "file", title, tags, folderId: null, addedAt: new Date().toISOString(), addedBy: "", mime: MIME_ESTILO, language: "json", content } };
  } catch (e) {
    return { ok: false, motivo: e instanceof Error ? e.message : "No se pudo guardar en tu Biblioteca." };
  }
}

function reunir(filas: { id: string; content: unknown; fecha?: string }[], origen: ElementoEstilo["origen"]): ListaEstilos {
  const elementos: ElementoEstilo[] = [];
  for (const f of filas) {
    const l = leerPaqueteEstilo(f.content);
    if (l.ok) elementos.push({ id: f.id, origen, estilo: l.estilo, fecha: f.fecha });
  }
  return { elementos, descartados: filas.length - elementos.length };
}

/** Lo guardado en la Biblioteca de la persona; si la nube no responde, la copia local (y lo dice). */
export async function listarBiblioteca(ref: EntityRef): Promise<ListaEstilos> {
  let soloLocal = false;
  const doc = await listLibrary(ref).catch(() => { soloLocal = true; return readLibrarySnapshot(ref); });
  const filas = doc.items.filter((i) => i.tags?.includes(ETIQUETA_ESTILO)).map((i) => ({ id: i.id, content: i.content, fecha: i.addedAt }));
  return { ...reunir(filas, "biblioteca"), ...(soloLocal ? { soloLocal } : {}) };
}

/** Los estilos que la comunidad ha publicado en la Librería. */
export async function listarLibreria(): Promise<ListaEstilos> {
  const filas = await listPublicItems({ category: CATEGORIA_ESTILOS });
  return reunir(filas.map((f) => ({ id: f.id, content: f.payload?.content, fecha: f.createdAt })), "libreria");
}
