import type { EntradaPaquete } from "./indice-paquetes";

export type { EntradaPaquete };

export interface OfertaPaquete {
    v: 1;
    k: "paquete-traductor";
    id: string;
    par: string;
    bytes: number;
    hash: string;
    version: string;
}

export function leerOferta(x: unknown): OfertaPaquete | null {
    if (!x || typeof x !== "object") return null;
    const o = x as Record<string, unknown>;

    if (o.v !== 1) return null;
    if (o.k !== "paquete-traductor") return null;
    if (typeof o.id !== "string") return null;

    const par = o.par;
    if (typeof par !== "string") return null;
    if (!/^[a-z]{2}-[a-z]{2}$/.test(par)) return null;

    const bytes = o.bytes;
    if (typeof bytes !== "number") return null;
    if (!Number.isInteger(bytes)) return null;
    if (bytes < 1) return null;
    if (bytes > 8 * 1024 ** 3) return null;

    const hash = o.hash;
    if (typeof hash !== "string") return null;
    if (hash.length !== 64) return null;
    if (!/^[0-9a-f]{64}$/.test(hash)) return null;

    if (typeof o.version !== "string") return null;

    return {
        v: 1,
        k: "paquete-traductor",
        id: o.id as string,
        par: o.par as string,
        bytes: o.bytes as number,
        hash: o.hash as string,
        version: o.version,
    };
}

export interface EntradaCatalogo {
    id: string;
    par: string;
    hash: string;
    bytes: number;
    version: string;
}

export function coincideConCatalogo(
    o: OfertaPaquete,
    catalogo: readonly EntradaCatalogo[]
): { ok: boolean; motivo?: string } {
    const encontrado = catalogo.find(
        (c) =>
            c.id === o.id &&
            c.par === o.par &&
            c.hash === o.hash &&
            c.bytes === o.bytes &&
            c.version === o.version
    );

    if (!encontrado) {
        return { ok: false, motivo: "No coincide con el catálogo verificado" };
    }
    return { ok: true };
}

export function necesitoPaquete(
    o: OfertaPaquete,
    instalados: readonly EntradaPaquete[]
): boolean {
    return !instalados.some((i) => i.id === o.id && i.hash === o.hash);
}

export async function verificarRecibido(
    o: OfertaPaquete,
    bytes: Uint8Array,
    hashear: (b: Uint8Array) => Promise<string>
): Promise<{ ok: boolean; motivo?: string }> {
    if (bytes.length !== o.bytes) {
        return { ok: false, motivo: "Bytes truncados" };
    }

    const hashCalculado = await hashear(bytes);
    if (hashCalculado !== o.hash) {
        return { ok: false, motivo: "Hash no coincide" };
    }

    return { ok: true };
}

export function pedirConfirmacion(
    o: OfertaPaquete,
    deNombre: string
): { titulo: string; texto: string } {
    const tamanoLegible = formatearTamano(o.bytes);

    return {
        titulo: "Confirmar instalación de paquete de traducción",
        texto:
            `La neurona "${deNombre}" ofrece el paquete ${o.par} (${tamanoLegible}). ` +
            `Versión: ${o.version}. ` +
            `La instalación nunca es automática; decide si aceptas.`,
    };
}

function formatearTamano(bytes: number): string {
    const GB = 1024 ** 3;
    const MB = 1024 ** 2;

    if (bytes >= GB) {
        const gb = bytes / GB;
        return gb % 1 === 0 ? `${gb} GB` : `${gb.toFixed(1)} GB`;
    }
    const mb = bytes / MB;
    return mb % 1 === 0 ? `${mb} MB` : `${mb.toFixed(1)} MB`;
}