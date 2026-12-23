/**
 * Estilos de menú y materiales en la Biblioteca y la Librería (EST1222B). Usa las vías que ya existen: `saveItem` para
 * guardar, `PublishDialog` (categoría «design») para publicar y el catálogo público para leer.
 */

import { listLibrary, readLibrarySnapshot, saveItem, type SavedItem } from "@/lib/library/entity-library";
import { listPublicItems } from "@/lib/library/public-catalog";
import type { EntityRef } from "@/lib/sync/entity-state";
import { ETIQUETA_ESTILO, MIME_ESTILO, archivoDePieza, leerPieza, piezaATexto, type AreaEstilo, type PiezaEstilo } from "./paquete";

export interface EstiloGuardado { id: string; pieza: PiezaEstilo }

export async function guardarPieza(ref: EntityRef, p: PiezaEstilo): Promise<SavedItem | null> {
  const content = piezaATexto(p);
  const title = archivoDePieza(p);
  const tags = [ETIQUETA_ESTILO, p.area];
  const refId = `estilo-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  try {
    const r = await saveItem(ref, { type: "file", refId, title, mime: MIME_ESTILO, language: "json", content, tags, description: "Estilo de StarSeed" }, null);
    return r.ok ? { id: r.id, type: "file", title, tags, folderId: null, addedAt: new Date().toISOString(), addedBy: "", mime: MIME_ESTILO, language: "json", content } : null;
  } catch { return null; }
}

function leerFila(id: string, contenido: unknown, area: AreaEstilo): EstiloGuardado[] {
  if (typeof contenido !== "string") return [];
  const l = leerPieza(contenido);
  return "pieza" in l && l.pieza.area === area ? [{ id, pieza: l.pieza }] : [];
}

export async function piezasGuardadas(ref: EntityRef, area: AreaEstilo): Promise<EstiloGuardado[]> {
  const doc = await listLibrary(ref).catch(() => readLibrarySnapshot(ref));
  return doc.items.filter((i) => i.tags?.includes(ETIQUETA_ESTILO)).flatMap((i) => leerFila(i.id, i.content, area));
}

export async function piezasPublicas(area: AreaEstilo): Promise<EstiloGuardado[]> {
  return (await listPublicItems({ category: "design" })).flatMap((p) => leerFila(p.id, p.payload?.content, area));
}
