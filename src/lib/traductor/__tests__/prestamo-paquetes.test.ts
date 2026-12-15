import { describe, expect, it } from "vitest";
import {
    coincideConCatalogo,
    leerOferta,
    necesitoPaquete,
    type OfertaPaquete,
    pedirConfirmacion,
    verificarRecibido,
} from "../prestamo-paquetes";
import type { EntradaPaquete } from "../indice-paquetes";

const HASH = "0".repeat(63) + "6";

const oferta: OfertaPaquete = {
    v: 1,
    k: "paquete-traductor",
    id: "pkg-es-en",
    par: "es-en",
    bytes: 3,
    hash: HASH,
    version: "1.2.0",
};

const hashearFalso = async (bytes: Uint8Array): Promise<string> => {
    const suma = bytes.reduce((total, byte) => total + byte, 0);
    return suma.toString(16).padStart(64, "0");
};

function entrada(version: string, hash: string = oferta.hash): EntradaPaquete {
    return {
        id: oferta.id,
        par: oferta.par,
        bytes: oferta.bytes,
        hash,
        version,
        instaladoEn: 0,
    };
}

describe("préstamo de paquetes de traducción", () => {
    it("lee una oferta válida", () => {
        expect(leerOferta(oferta)).toEqual(oferta);
    });

    it("rechaza una oferta con campos inválidos", () => {
        const invalidas = [
            { ...oferta, v: 2 },
            { ...oferta, k: "otro-tipo" },
            { ...oferta, par: "es" },
            { ...oferta, bytes: 0 },
            { ...oferta, bytes: 1.5 },
            { ...oferta, bytes: 8 * 1024 ** 3 + 1 },
            { ...oferta, hash: "abc" },
        ];

        for (const invalida of invalidas) {
            expect(leerOferta(invalida)).toBeNull();
        }
    });

    it("acepta solo una oferta que coincide en id, par, hash y bytes con el catálogo", () => {
        const catalogo = [{
            id: oferta.id,
            par: oferta.par,
            hash: oferta.hash,
            bytes: oferta.bytes,
            version: oferta.version,
        }];

        expect(coincideConCatalogo(oferta, catalogo)).toEqual({ ok: true });
        expect(coincideConCatalogo({ ...oferta, hash: "f".repeat(64) }, catalogo)).toEqual({
            ok: false,
            motivo: "No coincide con el catálogo verificado",
        });
        expect(coincideConCatalogo({ ...oferta, bytes: 4 }, catalogo)).toEqual({
            ok: false,
            motivo: "No coincide con el catálogo verificado",
        });
    });

    it("no necesita un paquete ya instalado en la misma versión o una más nueva", () => {
        expect(necesitoPaquete(oferta, [entrada("1.2.0")])).toBe(false);
        expect(necesitoPaquete(oferta, [entrada("1.3.0")])).toBe(false);
        expect(necesitoPaquete(oferta, [entrada("1.1.0")])).toBe(true);
        expect(necesitoPaquete(oferta, [entrada("1.2.0", "f".repeat(64))])).toBe(true);
    });

    it("verifica el tamaño y el hash de los bytes recibidos", async () => {
        await expect(verificarRecibido(oferta, new Uint8Array([1, 2, 3]), hashearFalso)).resolves.toEqual({
            ok: true,
        });
        await expect(verificarRecibido(oferta, new Uint8Array([1, 2]), hashearFalso)).resolves.toEqual({
            ok: false,
            motivo: "El tamaño recibido no coincide con la oferta",
        });
        await expect(verificarRecibido(oferta, new Uint8Array([1, 2, 4]), hashearFalso)).resolves.toEqual({
            ok: false,
            motivo: "El hash recibido no coincide con la oferta",
        });
    });

    it("prepara una confirmación con el tamaño y sin instalación automática", () => {
        const enGigabytes = pedirConfirmacion({ ...oferta, bytes: 1024 ** 3 }, "neurona-alfa");
        const enMegabytes = pedirConfirmacion({ ...oferta, bytes: 60 * 1024 ** 2 }, "neurona-alfa");

        expect(enGigabytes.titulo).toContain("Confirmar");
        expect(enGigabytes.texto).toContain("neurona-alfa");
        expect(enGigabytes.texto).toContain("GB");
        expect(enGigabytes.texto).toContain("no es automática");
        expect(enMegabytes.texto).toContain("MB");
    });
});
