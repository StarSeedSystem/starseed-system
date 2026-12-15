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

type ResultadoVerificacion = { ok: boolean; motivo?: string };

const BYTES_POR_GIB = 1024 ** 3;
const MAX_BYTES = 8 * BYTES_POR_GIB;
const HASH_HEX = /^[0-9a-fA-F]{64}$/;
const PAR_IDIOMAS = /^[a-z]{2}-[a-z]{2}$/;
function esTextoNoVacio(valor: unknown): valor is string {
    return typeof valor === "string" && valor.trim().length > 0;
}

export function leerOferta(x: unknown): OfertaPaquete | null {
    if (!x || typeof x !== "object") return null;
    const o = x as Record<string, unknown>;
    if (o.v !== 1 || o.k !== "paquete-traductor") return null;
    if (!esTextoNoVacio(o.id) || !esTextoNoVacio(o.version)) return null;
    if (typeof o.par !== "string" || !PAR_IDIOMAS.test(o.par)) return null;
    if (
        typeof o.bytes !== "number" ||
        !Number.isInteger(o.bytes) ||
        o.bytes < 1 ||
        o.bytes > MAX_BYTES
    ) {
        return null;
    }
    if (typeof o.hash !== "string" || !HASH_HEX.test(o.hash)) return null;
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
): ResultadoVerificacion {
    const coincide = catalogo.some((entrada) =>
        entrada.id === o.id &&
        entrada.par === o.par &&
        entrada.hash === o.hash &&
        entrada.bytes === o.bytes
    );

    if (!coincide) {
        return { ok: false, motivo: "No coincide con el catálogo verificado" };
    }
    return { ok: true };
}

function versionEsMayorOIgual(instalada: string, ofrecida: string): boolean {
    const partesInstalada = instalada.split(".").map((parte) => Number.parseInt(parte, 10));
    const partesOfrecida = ofrecida.split(".").map((parte) => Number.parseInt(parte, 10));
    const total = Math.max(partesInstalada.length, partesOfrecida.length);

    for (let indice = 0; indice < total; indice += 1) {
        const valorInstalada = Number.isFinite(partesInstalada[indice]) ? partesInstalada[indice] : 0;
        const valorOfrecida = Number.isFinite(partesOfrecida[indice]) ? partesOfrecida[indice] : 0;
        if (valorInstalada !== valorOfrecida) return valorInstalada > valorOfrecida;
    }
    return true;
}

export function necesitoPaquete(o: OfertaPaquete, instalados: readonly EntradaPaquete[]): boolean {
    return !instalados.some((instalado) =>
        instalado.hash === o.hash && versionEsMayorOIgual(instalado.version, o.version)
    );
}

export async function verificarRecibido(
    o: OfertaPaquete,
    bytes: Uint8Array,
    hashear: (b: Uint8Array) => Promise<string>
): Promise<ResultadoVerificacion> {
    if (bytes.length !== o.bytes) {
        return { ok: false, motivo: "El tamaño recibido no coincide con la oferta" };
    }

    let hash: string;
    try {
        hash = await hashear(bytes);
    } catch {
        return { ok: false, motivo: "No se pudo verificar el hash recibido" };
    }
    if (hash !== o.hash) {
        return { ok: false, motivo: "El hash recibido no coincide con la oferta" };
    }
    return { ok: true };
}

function formatoTamano(bytes: number): string {
    const enGigabytes = bytes >= BYTES_POR_GIB;
    const divisor = enGigabytes ? BYTES_POR_GIB : 1024 ** 2;
    return `${(bytes / divisor).toFixed(2).replace(".", ",")} ${enGigabytes ? "GB" : "MB"}`;
}

export function pedirConfirmacion(
    o: OfertaPaquete,
    deNombre: string
): { titulo: string; texto: string } {
    return {
        titulo: "Confirmar instalación del paquete de traducción",
        texto: `${deNombre} ofrece el paquete ${o.id} (${o.par}, versión ${o.version}) de ${formatoTamano(o.bytes)}. La instalación no es automática: necesitas confirmarla antes de instalarlo.`,
    };
}
