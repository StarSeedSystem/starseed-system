/**
 * LAB1220F · ayudas de prueba: aparatos de mentira con clave ECDSA P-256 REAL (WebCrypto), firmando igual que
 * `firmarOrdenControl` (bytes exactos de `JSON.stringify(carga)`, firma r‖s de 64 bytes). Nada de claves fijas.
 */
import { b64url } from "@/lib/chats-genesis/firma-aparato";
import { huellaDeSpki } from "@/lib/control-remoto/orden";
import type { ClaveConocida, Firmante } from "../orden-universal-firma";

export const CUENTA = "cuenta-de-prueba";
export const OTRA_CUENTA = "otra-cuenta-de-prueba";
export const MAC = "62d50afc-0000-4000-8000-000000000001";
export const BOARD = "e0b9faf2-0000-4000-8000-000000000003";
export const PHONE = "2f497ab2-0000-4000-8000-000000000004";

export interface AparatoPrueba {
    clave: ClaveConocida;
    firmar: Firmante;
}

export async function crearAparatoPrueba(cuenta: string, neurona: string): Promise<AparatoPrueba> {
    const subtle = globalThis.crypto.subtle;
    const par = (await subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"])) as CryptoKeyPair;
    const spki = b64url(new Uint8Array(await subtle.exportKey("spki", par.publicKey)));
    const huella = (await huellaDeSpki(subtle, spki)) as string;
    let seq = 0;
    const firmar: Firmante = async (construir, ctx) => {
        if (ctx.cuenta !== cuenta) throw new Error("otra-cuenta");
        const carga = construir({ cuenta, de: huella, seq: ++seq });
        const bytes = new TextEncoder().encode(JSON.stringify(carga));
        const firma = new Uint8Array(await subtle.sign({ name: "ECDSA", hash: "SHA-256" }, par.privateKey, bytes));
        return { v: 1, carga: b64url(bytes), firma: b64url(firma) };
    };
    return { clave: { huella, spki, cuenta, neurona }, firmar };
}

let n = 0;
/** Nonce con la forma del control entre neuronas (16-64 de base64url). */
export function nonceDePrueba(): string {
    n++;
    return `nonce-de-prueba-${String(n).padStart(6, "0")}`;
}

export function ordenCruda(t0: number, extra: Record<string, unknown> = {}): Record<string, unknown> {
    return {
        v: 1,
        id: `LAB-${Math.random().toString(36).slice(2, 10)}`,
        firma: "cuenta",
        caduca: new Date(t0 + 30 * 60_000).toISOString(),
        origen: MAC,
        destino: PHONE,
        ruta: { via: "auto", capa: "privada" },
        carga: { tipo: "mensaje" },
        criterios: { acuse: true, latenciaMaxMs: 800 },
        ...extra,
    };
}
