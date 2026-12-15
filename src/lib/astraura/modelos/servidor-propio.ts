import { DestinoIA, type Via } from "@/lib/recursos-ia/enrutado";

const BASE_URL_RE = /^https?:\/\//;

function idsValidos(ids: readonly string[]): string[] {
    const vistos = new Set<string>();
    const validos: string[] = [];
    for (const id of ids) {
        if (!id || id.length > 120) continue;
        if (vistos.has(id)) continue;
        vistos.add(id);
        validos.push(id);
        if (validos.length >= 50) break;
    }
    return validos;
}

export function modelosDeServidorPropio(
    destino: DestinoIA,
    ids: readonly string[],
): { id: string; nombre: string; baseUrl: string | null; neuronaId: string; via: Via; motivo: string; local: boolean }[] {
    if (!destino.baseUrl || !BASE_URL_RE.test(destino.baseUrl)) return [];

    const idsFiltrados = idsValidos(ids);
    if (idsFiltrados.length === 0) return [];

    return idsFiltrados.map((id) => ({
        id: `servidor-propio/${id}`,
        nombre: id,
        baseUrl: destino.baseUrl,
        neuronaId: destino.neuronaId ?? id,
        via: destino.via,
        motivo: destino.motivo,
        local: destino.via === "local" || destino.via === "malla-local",
    }));
}

export function elegirModeloPropio(
    modelos: readonly {
        id: string;
        nombre: string;
        baseUrl: string | null;
        neuronaId: string;
        via: Via;
        motivo: string;
        local: boolean;
    }[],
    preferido?: string,
): {
    id: string;
    nombre: string;
    baseUrl: string | null;
    neuronaId: string;
    via: Via;
    motivo: string;
    local: boolean;
} | null {
    if (modelos.length === 0) return null;

    if (preferido) {
        const encontrado = modelos.find((m) => m.id === preferido);
        if (encontrado) return encontrado;
    }

    return modelos[0];
}