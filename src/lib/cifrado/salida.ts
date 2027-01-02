/** Control de salida del cifrado opcional (CIF1224A): antes de copiar un cerebro fuera de StarSeed. */

import { listMemoryFiles } from "@/lib/cerebro/memory-files";
import { cifradoVigente, enAlcance, leerCifrado } from "@/lib/cifrado/cerebros";
import { esCifrado } from "@/lib/cifrado/nucleo.mjs";

/** Cuántas memorias que deberían ir cifradas siguen en claro. 0 = se puede enviar. Lanza si no se pudo comprobar. */
export async function prepararSalida(cerebro: { id: string; config?: Record<string, unknown> }): Promise<number> {
  const v = await cifradoVigente(cerebro.id, true);
  const cifrado = v.ok ? v.cifrado : leerCifrado(cerebro.config);
  if (!cifrado?.activo) return 0;
  const filas = await listMemoryFiles(cerebro.id, { forma: "guardada", estricta: true }).catch(() => {
    throw new Error("No se pudo comprobar el cifrado de las memorias. No se ha enviado nada; inténtalo de nuevo.");
  });
  return filas.filter((f) => enAlcance(cifrado, f) && !esCifrado(f.content)).length;
}
