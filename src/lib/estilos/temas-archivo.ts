/**
 * Temas completos que entran desde un archivo o desde la Biblioteca (PRE1222): se comprueba el tamaño, se validan las
 * capas del fondo con el catálogo de efectos instalado y se sanea el resto. Nada se aplica aquí: devuelve el tema
 * revisado para que la persona lo lea antes de instalarlo.
 */
import { importDesignFile, type DesignFile } from "@/lib/design/design-files";
import type { BackgroundLayer } from "@/lib/appearance/background-layers";
import { FORMATO_SET, validarSet } from "@/lib/appearance/sets-fondo";
import { MAX_TEMA_BYTES, esTemaCompleto, sanearTema, type TemaRevisado } from "./tema-completo";
import { crearIdTema, prefijosBiblioteca } from "./temas-almacen";

/** Las capas que pasan la revisión de fondos compartidos: sin cámara, micrófono ni direcciones ajenas. */
export async function capasSeguras(capas: unknown): Promise<{ capas: BackgroundLayer[]; ok: boolean }> {
  if (!Array.isArray(capas) || !capas.length) return { capas: [], ok: true };
  const { cargarCatalogo } = await import("@/lib/appearance/catalogo-shaders");
  const r = validarSet(
    { formato: FORMATO_SET, version: 1, id: "tema", nombre: "Fondo del tema", autor: "", licencias: [], base: null, capas, creado: new Date().toISOString() },
    { catalogo: await cargarCatalogo(), biblioteca: prefijosBiblioteca(), compartido: true },
  );
  return r.ok ? { capas: r.set.capas, ok: true } : { capas: [], ok: false };
}

export async function revisarArchivoTema(file: DesignFile): Promise<TemaRevisado | null> {
  if (!esTemaCompleto(file)) return null;
  const crudo = file.payload.temaCompleto as { config?: { background?: { layers?: unknown } } };
  const { capas, ok } = await capasSeguras(crudo.config?.background?.layers);
  const r = sanearTema(crudo, { id: crearIdTema(file.nombre), creado: new Date().toISOString(), biblioteca: prefijosBiblioteca(), capas });
  if (r && !ok) r.avisos.push("Los efectos del fondo no pasaron la revisión de seguridad: se quitan.");
  return r;
}

export type ResultadoArchivo = { ok: true; revisado: TemaRevisado } | { ok: false; motivo: string };

export async function leerArchivoTema(archivo: File): Promise<ResultadoArchivo> {
  if (archivo.size > MAX_TEMA_BYTES) return { ok: false, motivo: "Ese archivo pesa demasiado para ser un tema." };
  const file = await importDesignFile(archivo);
  if (!file) return { ok: false, motivo: "Ese archivo no es un diseño de StarSeed." };
  const revisado = await revisarArchivoTema(file);
  return revisado ? { ok: true, revisado } : { ok: false, motivo: "Es un diseño suelto, no un tema completo. Ábrelo desde Biblioteca, en Diseños." };
}
