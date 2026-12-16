import { EntradaPaquete } from "./indice-paquetes";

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
    return null;
}

export function coincideConCatalogo(
    o: OfertaPaquete,
    catalogo: readonly { id: string; par: string; hash: string; bytes: number; version: string }[]
): { ok: boolean; motivo?: string } {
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
    return { ok: false, motivo: "No implementado" };
}

export function pedirConfirmacion(
    o: OfertaPaquete,
    deNombre: string
): { titulo: string; texto: string } {
    return { titulo: "", texto: "" };
}