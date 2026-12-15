import { DestinoIA } from "./recursos-ia/enrutado";

function esHttp(url: string | null | undefined): url is string {
    if (url == null || url.trim() === "") return false;
    const lower = url.toLowerCase();
    return lower.startsWith("http://") || lower.startsWith("https://");
}

function esIdValido(id: string): boolean {
    const trimmed = id.trim();
    return trimmed.length > 0 && trimmed.length <= 120;
}

export interface ModeloServidorPropio {
    id: string;
    nombre: string;
    baseUrl: string;
    neuronaId: string | null;
    via: string;
    motivo: string;
    local: boolean;
}

export function modelosDeServidorPropio(destino: DestinoIA, ids: readonly string[]): ModeloServidorPropio[] {
    if (!esHttp(destino.baseUrl)) return [];

    const vista: string[] = [];
    const visto = new Set<string>();

    for (const id of ids) {
        if (!esIdValido(id)) continue;
        if (vista.includes(id)) continue;
        vista.push(id);
    }

    const max = 50;
    const cantidad = vista.length > max ? max : vista.length;

    const resultado: ModeloServidorPropio[] = [];
    for (let i = 0; i < cantidad; i++) {
        const id = vista[i];
        resultado.push({
            id: `servidor-propio/${id}`,
            nombre: id,
            baseUrl: destino.baseUrl,
            neuronaId: destino.neuronaId,
            via: destino.via,
            motivo: destino.motivo,
            local: destino.via === "local" || destino.via === "malla-local",
        });
    }

    return resultado;
}

export function elegirModeloPropio(modelos: readonly ModeloServidorPropio[], preferido?: string): ModeloServidorPropio | null {
    if (modelos.length === 0) return null;

    if (preferido) {
        const encontrado = modelos.find((m) => m.id === preferido);
        if (encontrado) return encontrado;
    }

    return modelos[0] ?? null;
}