import { describe, it, expect } from "vitest";
import {
    leerOferta,
    coincidirConCatalogo,
    necesitoPaquete,
    verificarRecibido,
    pedirConfirmacion,
    type OfertaPaquete,
    type CatalogoEntrada,
} from "../prestamo-paquetes";
import type { EntradaPaquete } from "../indice-paquetes";

function crearHashHex(longitud = 64): string {
    return "a".repeat(longitud);
}

describe("prestamo-paquetes", () => {
    describe("leerOferta", () => {
        it("devuelve null para entrada nula", () => {
            expect(leerOferta(null)).toBeNull();
        });

        it("devuelve null para entrada sin propiedad v", () => {
            expect(leerOferta({ k: "paquete-traductor", id: "test" })).toBeNull();
        });

        it("devuelve null para v que no es 1", () => {
            expect(leerOferta({ v: 2, k: "paquete-traductor", id: "test", par: "es-en", bytes: 100, hash: "a".repeat(64), version: "1.0.0" })).toBeNull();
        });

        it("devuelve null para k que no es paquete-traductor", () => {
            expect(leerOferta({ v: 1, k: "otro", id: "test", par: "es-en", bytes: 100, hash: "a".repeat(64), version: "1.0.0" })).toBeNull();
        });

        it("devuelve null para par con formato incorrecto", () => {
            expect(leerOferta({ v: 1, k: "paquete-traductor", id: "test", par: "frde", bytes: 100, hash: "a".repeat(64), version: "1.0.0" })).toBeNull();
            expect(leerOferta({ v: 1, k: "paquete-traductor", id: "test", par: "fr-de-extra", bytes: 100, hash: "a".repeat(64), version: "1.0.0" })).toBeNull();
        });

        it("devuelve null para bytes que no es entero", () => {
            expect(leerOferta({ v: 1, k: "paquete-traductor", id: "test", par: "es-en", bytes: 100.5, hash: "a".repeat(64), version: "1.0.0" })).toBeNull();
        });

        it("devuelve null para bytes fuera de rango 1..8 GiB", () => {
            expect(leerOferta({ v: 1, k: "paquete-traductor", id: "test", par: "es-en", bytes: 0, hash: "a".repeat(64), version: "1.0.0" })).toBeNull();
            expect(leerOferta({ v: 1, k: "paquete-traductor", id: "test", par: "es-en", bytes: 9 * 1024 * 1024 * 1024, hash: "a".repeat(64), version: "1.0.0" })).toBeNull();
        });

        it("devuelve null para hash de longitud incorrecta", () => {
            expect(leerOferta({ v: 1, k: "paquete-traductor", id: "test", par: "es-en", bytes: 100, hash: "a".repeat(63), version: "1.0.0" })).toBeNull();
            expect(leerOferta({ v: 1, k: "paquete-traductor", id: "test", par: "es-en", bytes: 100, hash: "g".repeat(64), version: "1.0.0" })).toBeNull();
        });

        it("devuelve la oportunidad para entrada válida", () => {
            const hash = crearHashHex();
            const raw = { v: 1, k: "paquete-traductor", id: "test-id", par: "es-en", bytes: 60000000, hash, version: "1.0.0" };
            const oferta = leerOferta(raw);
            expect(oferta).toEqual({ v: 1, k: "paquete-traductor", id: "test-id", par: "es-en", bytes: 60000000, hash, version: "1.0.0" });
        });
    });

    describe("coincidirConCatalogo", () => {
        const catalogo: readonly CatalogoEntrada[] = [
            { id: "es-en-1", par: "es-en", hash: "a".repeat(64), bytes: 60000000, version: "1.0.0" },
            { id: "en-es-1", par: "en-es", hash: "b".repeat(64), bytes: 60000000, version: "1.0.0" },
        ];

        it("devuelve ok:true cuando coincide exacto", () => {
            const oferta: OfertaPaquete = { v: 1, k: "paquete-traductor", id: "es-en-1", par: "es-en", bytes: 60000000, hash: "a".repeat(64), version: "1.0.0" };
            expect(coincidirConCatalogo(oferta, catalogo)).toEqual({ ok: true });
        });

        it("devuelve ok:false con motivo cuando no coincide con el catalogo", () => {
            const oferta: OfertaPaquete = { v: 1, k: "paquete-traductor", id: "otro", par: "es-en", bytes: 60000000, hash: "a".repeat(64), version: "1.0.0" };
            const resultado = coincidirConCatalogo(oferta, catalogo);
            expect(resultado.ok).toBe(false);
            expect(resultado.motivo).toBe("No coincide con el catálogo verificado");
        });
    });

    describe("necesitoPaquete", () => {
        it("devuelve false si ya tengo la misma versión con el mismo hash", () => {
            const oferta: OfertaPaquete = { v: 1, k: "paquete-traductor", id: "es-en-1", par: "es-en", bytes: 60000000, hash: "a".repeat(64), version: "1.0.0" };
            const instalados: readonly EntradaPaquete[] = [
                { id: "es-en-1", par: "es-en", bytes: 60000000, hash: "a".repeat(64), version: "1.0.0", instaladoEn: 1 },
            ];
            expect(necesitoPaquete(oferta, instalados)).toBe(false);
        });

        it("devuelve false si tengo una versión más nueva con el mismo hash", () => {
            const oferta: OfertaPaquete = { v: 1, k: "paquete-traductor", id: "es-en-1", par: "es-en", bytes: 60000000, hash: "a".repeat(64), version: "1.0.0" };
            const instalados: readonly EntradaPaquete[] = [
                { id: "es-en-1", par: "es-en", bytes: 60000000, hash: "a".repeat(64), version: "1.0.1", instaladoEn: 1 },
            ];
            expect(necesitoPaquete(oferta, instalados)).toBe(false);
        });

        it("devuelve true si no tengo el paquete", () => {
            const oferta: OfertaPaquete = { v: 1, k: "paquete-traductor", id: "es-en-1", par: "es-en", bytes: 60000000, hash: "a".repeat(64), version: "1.0.0" };
            const instalados: readonly EntradaPaquete[] = [];
            expect(necesitoPaquete(oferta, instalados)).toBe(true);
        });

        it("devuelve true si tengo paquete pero con hash diferente", () => {
            const oferta: OfertaPaquete = { v: 1, k: "paquete-traductor", id: "es-en-1", par: "es-en", bytes: 60000000, hash: "a".repeat(64), version: "1.0.0" };
            const instalados: readonly EntradaPaquete[] = [
                { id: "es-en-1", par: "es-en", bytes: 60000000, hash: "b".repeat(64), version: "1.0.0", instaladoEn: 1 },
            ];
            expect(necesitoPaquete(oferta, instalados)).toBe(true);
        });
    });

    describe("verificarRecibido", () => {
        it("devuelve ok:false si la longitud no coincide", async () => {
            const oferta: OfertaPaquete = { v: 1, k: "paquete-traductor", id: "es-en-1", par: "es-en", bytes: 100, hash: "a".repeat(64), version: "1.0.0" };
            const bytes = new Uint8Array(50);
            const hash = async (b: Uint8Array) => "a".repeat(64);
            const resultado = await verificarRecibido(oferta, bytes, hash);
            expect(resultado.ok).toBe(false);
            expect(resultado.motivo).toBe("Tamaño de bytes no coincide");
        });

        it("devuelve ok:false si el hash no coincide", async () => {
            const oferta: OfertaPaquete = { v: 1, k: "paquete-traductor", id: "es-en-1", par: "es-en", bytes: 60, hash: "a".repeat(64), version: "1.0.0" };
            const bytes = new Uint8Array(60);
            const hash = async (b: Uint8Array) => "b".repeat(64);
            const resultado = await verificarRecibido(oferta, bytes, hash);
            expect(resultado.ok).toBe(false);
            expect(resultado.motivo).toBe("Hash de bytes no coincide");
        });

        it("devuelve ok:true cuando todo coincide", async () => {
            const oferta: OfertaPaquete = { v: 1, k: "paquete-traductor", id: "es-en-1", par: "es-en", bytes: 60, hash: "a".repeat(64), version: "1.0.0" };
            const bytes = new Uint8Array(60);
            const hash = async (b: Uint8Array) => "a".repeat(64);
            const resultado = await verificarRecibido(oferta, bytes, hash);
            expect(resultado.ok).toBe(true);
        });
    });

    describe("pedirConfirmacion", () => {
        it("devuelve titulo y texto en espanol con tamaño legible", () => {
            const oferta: OfertaPaquete = { v: 1, k: "paquete-traductor", id: "es-en-1", par: "es-en", bytes: 104857600, hash: "a".repeat(64), version: "1.0.0" };
            const resultado = pedirConfirmacion(oferta, "otro-nodo");
            expect(resultado.titulo).toBe("Confirmar préstamo de paquete de traducción");
            expect(resultado.texto).toContain("100 MB");
            expect(resultado.texto).toContain("es-en");
            expect(resultado.texto).toContain("otro-nodo");
        });

        it("muestra tamaño en GB cuando corresponde", () => {
            const oferta: OfertaPaquete = { v: 1, k: "paquete-traductor", id: "es-en-1", par: "es-en", bytes: 5 * 1024 * 1024 * 1024, hash: "a".repeat(64), version: "1.0.0" };
            const resultado = pedirConfirmacion(oferta, "otro-nodo");
            expect(resultado.texto).toContain("5 GB");
        });
    });
});