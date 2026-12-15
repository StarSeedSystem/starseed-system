import type { Via } from "@/lib/recursos-ia/tipos";

/**
 * Módulo puro: modela las capacidades del servidor propio de IA.
 * RIA1214A: el servidor propio (puerto 4480) debe ser elegible como modelo.
 */

export interface DestinoIA {
    via: Via;
    neuronaId: string | null;
    baseUrl: string | null;
    motivo: string;
}

export interface ModeloDescriptor {
    id: string;
    nombre: string;
    baseUrl: string;
    neuronaId: string | null;
    via: string;
    motivo: string;
    local: boolean;
}

export function modelosDeServidorPropio(destino: DestinoIA, ids: readonly string[]): ModeloDescriptor[] {
    if (!destino.baseUrl || !destino.baseUrl.startsWith("http")) {
        return [];
    }

    const modelos: ModeloDescriptor[] = [];
    const idsUnicos = Array.from(new Set(ids));
    
    for (const id of idsUnicos.slice(0, 50)) {
        if (id.length === 0 || id.length > 120) continue;
        
        modelos.push({
            id: `servidor-propio/${id}`,
            nombre: id,
            baseUrl: destino.baseUrl,
            neuronaId: destino.neuronaId,
            via: destino.via,
            motivo: destino.motivo,
            local: destino.via === "local" || destino.via === "malla-local",
        });
    }

    return modelos;
}

export function elegirModeloPropio(modelos: ModeloDescriptor[], preferido?: string): ModeloDescriptor | null {
    if (modelos.length === 0) return null;
    if (preferido) {
        const encontrado = modelos.find((m) => m.id === preferido || m.nombre === preferido);
        if (encontrado) return encontrado;
    }
    return modelos[0];
}
