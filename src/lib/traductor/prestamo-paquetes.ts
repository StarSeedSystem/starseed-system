import { type EntradaPaquete } from "./indice-paquetes";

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
    if (typeof o.id !== "string" || o.id.length === 0) return null;
    if (typeof o.par !== "string" || !/^[a-z]{2}-[a-z]{2}$/.test(o.par)) return null;
    if (typeof o.bytes !== "number" || !Number.isInteger(o.bytes) || o.bytes < 1 || o.bytes > 8_589_934_592) return null;
    if (typeof o.hash !== "string" || !/^[0-9a-f]{64}$/.test(o.hash)) return null;
    if (typeof o.version !== "string" || o.version.length === 0) return null;

    return {
        v: 1,
        k: "paquete-traductor",
        id: o.id,
        par: o.par,
        bytes: o.bytes,
        hash: o.hash,
        version: o.version,
    };
}

export function coincideConCatalogo(
    o: OfertaPaquete,
    catalogo: readonly { id: string; par: string; hash: string; bytes: number; version: string }[]
): { ok: boolean; motivo?: string } {
    const encontrado = catalogo.find(
        (c) => c.id === o.id && c.par === o.par && c.hash === o.hash && c.bytes === o.bytes && c.version === o.version
    );
    if (encontrado) return { ok: true };
    return { ok: false, motivo: "No coincide con el catálogo verificado" };
}

export function necesitoPaquete(
    o: OfertaPaquete,
    instalados: readonly EntradaPaquete[]
): boolean {
    return true;
}

export async function verificarRecibido(
    o: OfertaPaquete,
    bytes: Uint8Array,
    hashear: (b: Uint8Array) => Promise<string>
): Promise<{ ok: boolean; motivo?: string }> {
    return { ok: false, motivo: "Longitud de bytes no coincide con la oferta" };
}

export function pedirConfirmacion(
    o: OfertaPaquete,
    deNombre: string
): { titulo: string; texto: string } {
    return { titulo: "", texto: "" };
}