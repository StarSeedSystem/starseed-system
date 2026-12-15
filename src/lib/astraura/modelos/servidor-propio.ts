import type { DestinoIA } from "@/lib/recursos-ia/enrutado";
import type { Via } from "@/lib/recursos-ia/tipos";

export interface DescriptorModeloPropio {
  id: string;
  nombre: string;
  baseUrl: string;
  neuronaId: string | null;
  via: Via;
  motivo: string;
  local: boolean;
}

const MAX_MODELOS = 50;
const LIMITE_ID_CARACTERES = 120;

function textoValido(x: string | null | undefined): x is string {
  return typeof x === "string" && x.trim() !== "";
}

export function modelosDeServidorPropio(destino: DestinoIA, ids: readonly string[]): DescriptorModeloPropio[] {
  if (!destino.baseUrl || !textoValido(destino.baseUrl)) return [];
  if (!destino.baseUrl.toLowerCase().startsWith("http://") && !destino.baseUrl.toLowerCase().startsWith("https://")) {
    return [];
  }
  const idsUnicos = Array.from(new Set(ids.filter((id) => typeof id === "string" && id.length <= LIMITE_ID_CARACTERES)));
  const idsRecortados = idsUnicos.slice(0, MAX_MODELOS);
  return idsRecortados.map((id) => ({
    id: `servidor-propio/${id}`,
    nombre: id,
    baseUrl: destino.baseUrl,
    neuronaId: destino.neuronaId,
    via: destino.via,
    motivo: destino.motivo,
    local: destino.via === "local" || destino.via === "malla-local",
  }));
}

export function elegirModeloPropio(
  modelos: readonly DescriptorModeloPropio[],
  preferido?: string,
): DescriptorModeloPropio | null {
  if (modelos.length === 0) return null;
  if (preferido) {
    const encontrado = modelos.find((m) => m.id === preferido);
    if (encontrado) return encontrado;
  }
  return modelos[0] ?? null;
}