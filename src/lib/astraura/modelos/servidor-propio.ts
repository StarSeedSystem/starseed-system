import type { DestinoIA } from "@/lib/recursos-ia/enrutado";

/** Descriptor de un modelo servido por el servidor propio de IA. */
export interface ModeloServidorPropio {
  /** Id con prefijo: "servidor-propio/<id-original>". */
  id: string;
  /** Id original tal como se recibió. */
  nombre: string;
  /** URL base OpenAI-compatible del servidor propio (ej. http://127.0.0.1:4480/v1). */
  baseUrl: string;
  /** Id de la neurona que aloja el servidor. */
  neuronaId: string | null;
  /** Vía de acceso al servidor. */
  via: DestinoIA["via"];
  /** Motivo legible del destino. */
  motivo: string;
  /** True si la vía es local o malla-local (acceso sin internet). */
  local: boolean;
}

/**
 * Convierte un destino de IA y una lista de ids en descriptores de modelos del servidor propio.
 * PURO: sin red, sin disco, sin efectos laterales.
 *
 * @param destino - DestinoIA con baseUrl, via, neuronaId y motivo.
 * @param ids - Lista de ids de modelos (ej. ["qwen3.5:9b", "gemma2:27b"]).
 * @returns Array de ModeloServidorPropio (máx. 50, sin vacíos, sin repetidos, sin ids >120 chars).
 *          Devuelve [] si baseUrl es null/vacío o no usa esquema http/https.
 */
export function modelosDeServidorPropio(
  destino: DestinoIA,
  ids: readonly string[],
): readonly ModeloServidorPropio[] {
  const baseUrl = destino.baseUrl;
  if (!baseUrl || typeof baseUrl !== "string" || baseUrl.trim() === "") {
    return [];
  }
  try {
    const url = new URL(baseUrl);
    if (url.protocol !== "http:" && url.protocol !== "https:") {
      return [];
    }
  } catch {
    return [];
  }

  const vistos = new Set<string>();
  const resultado: ModeloServidorPropio[] = [];
  const esLocal = destino.via === "local" || destino.via === "malla-local";

  for (const id of ids) {
    if (resultado.length >= 50) break;
    if (!id || id.length > 120) continue;
    if (vistos.has(id)) continue;
    vistos.add(id);

    resultado.push({
      id: `servidor-propio/${id}`,
      nombre: id,
      baseUrl,
      neuronaId: destino.neuronaId,
      via: destino.via,
      motivo: destino.motivo,
      local: esLocal,
    });
  }

  return resultado;
}

/**
 * Elige un modelo de la lista: el preferido si existe, si no el primero, o null si no hay modelos.
 * PURO: sin efectos laterales.
 *
 * @param modelos - Lista de modelos del servidor propio.
 * @param preferido - Nombre original del modelo preferido (sin prefijo "servidor-propio/").
 * @returns El modelo elegido o null.
 */
export function elegirModeloPropio(
  modelos: readonly ModeloServidorPropio[],
  preferido?: string,
): ModeloServidorPropio | null {
  if (modelos.length === 0) return null;

  if (preferido) {
    const encontrado = modelos.find((m) => m.nombre === preferido);
    if (encontrado) return encontrado;
  }

  return modelos[0];
}