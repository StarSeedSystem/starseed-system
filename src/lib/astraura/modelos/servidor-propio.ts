// Servidor de IA propio (puerto 4480, ruta /v1) como origen de modelos de Astraura (RIA1214A · BKL1214).
// Convierte un DestinoIA (src/lib/recursos-ia/enrutado.ts) en modelos elegibles con prefijo
// «servidor-propio/», para que la topología «servidor-propio» aparezca en el selector de Astraura.
// Módulo PURO: sin node:*, sin fetch ni disco; la lista de ids la recibe quien llama.

import type { DestinoIA } from "@/lib/recursos-ia/enrutado";
import type { Via } from "@/lib/recursos-ia/tipos";

/** Tope de descriptores que produce una llamada (presupuesto de UI, nunca un catálogo gigante). */
export const MAXIMO_MODELOS_PROPIOS = 50;

/** Largo máximo de un id de modelo del servidor; los más largos se descartan. */
export const MAXIMO_LARGO_ID = 120;

/** Prefijo con el que Astraura nombra los modelos del servidor propio. */
export const PREFIJO_ID_PROPIO = "servidor-propio";

/** Un modelo servido por el servidor propio de IA, listo para el selector de Astraura. */
export interface ModeloServidorPropio {
  /** Identidad completa en Astraura: «servidor-propio/<id>». */
  id: string;
  /** Lo que ve la persona: el id tal como lo publica el servidor (GET /v1/models). */
  nombre: string;
  /** `http://<host>:4480/v1` que trae el destino. */
  baseUrl: string;
  /** Neurona que procesa (null si el destino no la conoce todavía). */
  neuronaId: string | null;
  /** Vía por la que se llega al servidor. */
  via: Via;
  /** En palabras de la persona: por qué este destino. */
  motivo: string;
  /** true si la vía no atraviesa internet (local o malla local). */
  local: boolean;
}

/** Dirección utilizable: ni null, ni vacía, ni con un esquema que no sea http o https (p. ej. ftp:). */
function baseUrlUtilizable(baseUrl: string | null): baseUrl is string {
  return typeof baseUrl === "string" && baseUrl.trim() !== "" && /^https?:\/\//i.test(baseUrl);
}

/** Un descriptor por id (en orden, sin repetir y con tope), o [] si el destino no tiene dirección http(s). */
export function modelosDeServidorPropio(destino: DestinoIA, ids: readonly string[]): ModeloServidorPropio[] {
  if (!baseUrlUtilizable(destino.baseUrl)) return [];
  const local = destino.via === "local" || destino.via === "malla-local";
  const vistos = new Set<string>();
  const modelos: ModeloServidorPropio[] = [];
  for (const id of ids) {
    if (typeof id !== "string" || id.trim() === "" || id.length > MAXIMO_LARGO_ID) continue;
    if (vistos.has(id)) continue;
    vistos.add(id);
    modelos.push({
      id: `${PREFIJO_ID_PROPIO}/${id}`,
      nombre: id,
      baseUrl: destino.baseUrl,
      neuronaId: destino.neuronaId,
      via: destino.via,
      motivo: destino.motivo,
      local,
    });
    if (modelos.length >= MAXIMO_MODELOS_PROPIOS) break;
  }
  return modelos;
}

/** El preferido si está, si no el primero, o null si no hay modelos. */
export function elegirModeloPropio(
  modelos: readonly ModeloServidorPropio[],
  preferido?: string | null,
): ModeloServidorPropio | null {
  return modelos.find((m) => m.id === preferido) ?? modelos[0] ?? null;
}
