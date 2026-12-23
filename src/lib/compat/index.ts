/*
 * Programas de otros sistemas (CMP1223A) · puerta única, para importar a demanda:
 *   const { formasDeAbrir, abrirConForma } = await import("@/lib/compat");
 * Ninguna de las dos lanza. Contrato: architecture/programas-de-otros-sistemas-1223.md.
 */

import { planificarFormas } from "./formas";
import { abrirConNativo, estadoNativo } from "./nativo";
import type { ArchivoCompat, FormaDeAbrir, PeticionFormas, ResultadoAbrir } from "./tipos";

export type * from "./tipos";
export { clasePrograma } from "./formas";
export { sistemaDelAparato } from "./nativo";

/** Formas de abrir el archivo en este aparato, de la mejor a la peor. Vacía si no hay nada que ofrecer. */
export async function formasDeAbrir(p: PeticionFormas): Promise<FormaDeAbrir[]> {
  try {
    let capacidades = p.capacidades;
    if (!capacidades?.instalados) {
      const e = await estadoNativo();
      capacidades = { ...capacidades, instalados: e?.motores.filter((m) => m.instalado).map((m) => m.id) ?? [] };
    }
    if (capacidades.wasm === undefined) capacidades = { ...capacidades, wasm: typeof WebAssembly !== "undefined" };
    return planificarFormas({ ...p, capacidades });
  } catch {
    return [];
  }
}

/** Abre el archivo con esa forma y espera a que la persona termine. Siempre sobre una copia. */
export async function abrirConForma(forma: FormaDeAbrir, archivo: ArchivoCompat): Promise<ResultadoAbrir> {
  try {
    if (forma.estado !== "listo") return { ok: false, motivo: forma.motivo };
    if (forma.motor === "linux-integrado") {
      const { abrirVentanaLinux } = await import("@/components/compat/abrir-ventana-linux");
      return await abrirVentanaLinux(archivo);
    }
    return await abrirConNativo(forma.motor, archivo);
  } catch (e) {
    return { ok: false, motivo: e instanceof Error ? e.message : "No se pudo abrir." };
  }
}
