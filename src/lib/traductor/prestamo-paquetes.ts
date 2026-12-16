import type { EntradaPaquete } from "./indice-paquetes";

export interface OfertaPaquete {
    v: 1;
    k: "paquete-traductor";
    id: string;
    par: string;
    bytes: number;
    hash: string;
    version: string;
}

export interface CatalogoEntrada {
    id: string;
    par: string;
    hash: string;
    bytes: number;
    version: string;
}

const HASH_LENGTH = 64;
const BYTES_MAX = 8 * 1024 * 1024 * 1024;

function esHashHexValido(hash: string): boolean {
    if (hash.length !== HASH_LENGTH) return false;
    return /^[a-f0-9]+$/.test(hash);
}

function esParValido(par: string): boolean {
    const partes = par.split("-");
    return partes.length === 2 && partes[0].length === 2 && partes[1].length === 2;
}

export function leerOferta(x: unknown): OfertaPaquete | null {
    if (!x || typeof x !== "object") return null;
    const o = x as Record<string, unknown>;
    
    if (o.v !== 1) return null;
    if (o.k !== "paquete-traductor") return null;
    if (typeof o.id !== "string") return null;
    if (typeof o.par !== "string" || !esParValido(o.par)) return null;
    if (typeof o.bytes !== "number" || !Number.isInteger(o.bytes) || o.bytes < 1 || o.bytes > BYTES_MAX) return null;
    if (typeof o.hash !== "string" || !esHashHexValido(o.hash)) return null;
    if (typeof o.version !== "string") return null;
    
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

export function coincidirConCatalogo(
    o: OfertaPaquete,
    catalogo: readonly CatalogoEntrada[]
): { ok: boolean; motivo?: string } {
    const encontrado = catalogo.find(e => 
        e.id === o.id && 
        e.par === o.par && 
        e.hash === o.hash && 
        e.bytes === o.bytes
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
    const instalado = instalados.find(e => e.id === o.id);
    if (!instalado) return true;
    if (instalado.hash !== o.hash) return true;
    return false;
}

type Hashear = (b: Uint8Array) => Promise<string>;

export async function verificarRecibido(
    o: OfertaPaquete,
    bytes: Uint8Array,
    hashear: Hashear
): Promise<{ ok: boolean; motivo?: string }> {
    if (bytes.length !== o.bytes) {
        return { ok: false, motivo: "Tamaño de bytes no coincide" };
    }
    const hashCalculado = await hashear(bytes);
    if (hashCalculado !== o.hash) {
        return { ok: false, motivo: "Hash de bytes no coincide" };
    }
    return { ok: true };
}

export function pedirConfirmacion(
    o: OfertaPaquete,
    deNombre: string
): { titulo: string; texto: string } {
    const tamanoBytes = o.bytes;
    const tamanoGb = tamanoBytes / (1024 * 1024 * 1024);
    const tamanoMb = tamanoBytes / (1024 * 1024);
    
    let tamanoLegible: string;
    if (tamanoGb >= 1) {
        tamanoLegible = `${tamanoGb} GB`;
    } else {
        tamanoLegible = `${Math.round(tamanoMb)} MB`;
    }
    
    return {
        titulo: "Confirmar préstamo de paquete de traducción",
        texto: `El nodo "${deNombre}" quiere prestarte el paquete de traducción "${o.par}" (versión ${o.version}, ${tamanoLegible}). La instalación no es automática. ¿Aceptas?`,
    };
}