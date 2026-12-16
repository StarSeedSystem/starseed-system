import { describe, expect, it } from "vitest";
import {
    type OfertaPaquete,
    leerOferta,
    coincideConCatalogo,
    necesitoPaquete,
    verificarRecibido,
    pedirConfirmacion,
    type EntradaPaquete,
} from "../prestamo-paquetes";

const HASH_FALSO = "a".repeat(64);
const HASH_FALSO_2 = "b".repeat(64);

const OFERTA_VALIDA: OfertaPaquete = {
    v: 1,
    k: "paquete-traductor",
    id: "Xenova/opus-mt-es-en",
    par: "es-en",
    bytes: 60_000_000,
    hash: HASH_FALSO,
    version: "1.0.0",
};

const CATALOGO_VALIDO = [
    {
        id: "Xenova/opus-mt-es-en",
        par: "es-en",
        hash: HASH_FALSO,
        bytes: 60_000_000,
        version: "1.0.0",
    },
] as const;

const INSTALADOS_VACIO: readonly EntradaPaquete[] = [];
const INSTALADOS_MISMA_VERSION: readonly EntradaPaquete[] = [
    {
        id: "Xenova/opus-mt-es-en",
        par: "es-en",
        bytes: 60_000_000,
        hash: HASH_FALSO,
        version: "1.0.0",
        instaladoEn: Date.now(),
    },
];
const INSTALADOS_VERSION_NUEVA_MISMO_HASH: readonly EntradaPaquete[] = [
    {
        id: "Xenova/opus-mt-es-en",
        par: "es-en",
        bytes: 60_000_000,
        hash: HASH_FALSO,
        version: "2.0.0",
        instaladoEn: Date.now(),
    },
];
const INSTALADOS_VERSION_NUEVA_DISTINTO_HASH: readonly EntradaPaquete[] = [
    {
        id: "Xenova/opus-mt-es-en",
        par: "es-en",
        bytes: 60_000_000,
        hash: HASH_FALSO_2,
        version: "2.0.0",
        instaladoEn: Date.now(),
    },
];

describe("prestamo de paquetes de traducción", () => {
    describe("leerOferta", () => {
        it("devuelve la oferta válida tal cual", () => {
            const resultado = leerOferta(OFERTA_VALIDA);
            expect(resultado).toEqual(OFERTA_VALIDA);
        });

        it("devuelve null si falta v", () => {
            const { v, ...resto } = OFERTA_VALIDA;
            expect(leerOferta(resto)).toBeNull();
        });

        it("devuelve null si v no es 1", () => {
            expect(leerOferta({ ...OFERTA_VALIDA, v: 2 })).toBeNull();
        });

        it("devuelve null si k no es 'paquete-traductor'", () => {
            expect(leerOferta({ ...OFERTA_VALIDA, k: "otro" })).toBeNull();
        });

        it("devuelve null si id no es string", () => {
            expect(leerOferta({ ...OFERTA_VALIDA, id: 123 })).toBeNull();
        });

        it("devuelve null si par no tiene formato xx-yy", () => {
            expect(leerOferta({ ...OFERTA_VALIDA, par: "es" })).toBeNull();
            expect(leerOferta({ ...OFERTA_VALIDA, par: "es-en-fr" })).toBeNull();
            expect(leerOferta({ ...OFERTA_VALIDA, par: "ES-EN" })).toBeNull();
        });

        it("devuelve null si bytes no es entero 1..8 GiB", () => {
            expect(leerOferta({ ...OFERTA_VALIDA, bytes: 0 })).toBeNull();
            expect(leerOferta({ ...OFERTA_VALIDA, bytes: -1 })).toBeNull();
            expect(leerOferta({ ...OFERTA_VALIDA, bytes: 8 * 1024 ** 3 + 1 })).toBeNull();
            expect(leerOferta({ ...OFERTA_VALIDA, bytes: 1.5 })).toBeNull();
        });

        it("devuelve null si hash no es hex de 64 caracteres", () => {
            expect(leerOferta({ ...OFERTA_VALIDA, hash: "a".repeat(63) })).toBeNull();
            expect(leerOferta({ ...OFERTA_VALIDA, hash: "a".repeat(65) })).toBeNull();
            expect(leerOferta({ ...OFERTA_VALIDA, hash: "g".repeat(64) })).toBeNull();
            expect(leerOferta({ ...OFERTA_VALIDA, hash: "A".repeat(64) })).toBeNull();
        });

        it("devuelve null si version no es string", () => {
            expect(leerOferta({ ...OFERTA_VALIDA, version: 1 })).toBeNull();
        });

        it("devuelve null para valores no objeto", () => {
            expect(leerOferta(null)).toBeNull();
            expect(leerOferta("string")).toBeNull();
            expect(leerOferta(123)).toBeNull();
            expect(leerOferta([])).toBeNull();
        });
    });

    describe("coincideConCatalogo", () => {
        it("devuelve ok:true si coincide exactamente en id, par, hash y bytes", () => {
            const resultado = coincideConCatalogo(OFERTA_VALIDA, CATALOGO_VALIDO);
            expect(resultado).toEqual({ ok: true });
        });

        it("devuelve ok:false y motivo si el id no coincide", () => {
            const oferta = { ...OFERTA_VALIDA, id: "otro" };
            const resultado = coincideConCatalogo(oferta, CATALOGO_VALIDO);
            expect(resultado).toEqual({
                ok: false,
                motivo: "No coincide con el catálogo verificado",
            });
        });

        it("devuelve ok:false y motivo si el par no coincide", () => {
            const oferta = { ...OFERTA_VALIDA, par: "en-es" };
            const resultado = coincideConCatalogo(oferta, CATALOGO_VALIDO);
            expect(resultado).toEqual({
                ok: false,
                motivo: "No coincide con el catálogo verificado",
            });
        });

        it("devuelve ok:false y motivo si el hash no coincide", () => {
            const oferta = { ...OFERTA_VALIDA, hash: HASH_FALSO_2 };
            const resultado = coincideConCatalogo(oferta, CATALOGO_VALIDO);
            expect(resultado).toEqual({
                ok: false,
                motivo: "No coincide con el catálogo verificado",
            });
        });

        it("devuelve ok:false y motivo si los bytes no coinciden", () => {
            const oferta = { ...OFERTA_VALIDA, bytes: 60_000_001 };
            const resultado = coincideConCatalogo(oferta, CATALOGO_VALIDO);
            expect(resultado).toEqual({
                ok: false,
                motivo: "No coincide con el catálogo verificado",
            });
        });

        it("devuelve ok:false y motivo si la versión no coincide", () => {
            const oferta = { ...OFERTA_VALIDA, version: "2.0.0" };
            const resultado = coincideConCatalogo(oferta, CATALOGO_VALIDO);
            expect(resultado).toEqual({
                ok: false,
                motivo: "No coincide con el catálogo verificado",
            });
        });

        it("devuelve ok:false y motivo con catálogo vacío", () => {
            const resultado = coincideConCatalogo(OFERTA_VALIDA, []);
            expect(resultado).toEqual({
                ok: false,
                motivo: "No coincide con el catálogo verificado",
            });
        });
    });

    describe("necesitoPaquete", () => {
        it("devuelve true si no hay nada instalado", () => {
            expect(necesitoPaquete(OFERTA_VALIDA, INSTALADOS_VACIO)).toBe(true);
        });

        it("devuelve false si ya está instalada la misma versión con mismo hash", () => {
            expect(necesitoPaquete(OFERTA_VALIDA, INSTALADOS_MISMA_VERSION)).toBe(false);
        });

        it("devuelve false si hay versión más nueva con el mismo hash", () => {
            expect(necesitoPaquete(OFERTA_VALIDA, INSTALADOS_VERSION_NUEVA_MISMO_HASH)).toBe(false);
        });

        it("devuelve true si hay versión más nueva pero con hash distinto", () => {
            expect(necesitoPaquete(OFERTA_VALIDA, INSTALADOS_VERSION_NUEVA_DISTINTO_HASH)).toBe(true);
        });

        it("compara solo por id y hash, ignorando otros campos", () => {
            const instalados: readonly EntradaPaquete[] = [
                {
                    id: "Xenova/opus-mt-es-en",
                    par: "xx-yy",
                    bytes: 1,
                    hash: HASH_FALSO,
                    version: "99.99.99",
                    instaladoEn: 0,
                },
            ];
            expect(necesitoPaquete(OFERTA_VALIDA, instalados)).toBe(false);
        });
    });

    describe("verificarRecibido", () => {
        const hashear = async (bytes: Uint8Array): Promise<string> => {
            // Hash determinista simple para tests: suma de bytes modulo 256 repetida
            let sum = 0;
            for (const b of bytes) sum += b;
            const byte = sum % 256;
            return byte.toString(16).padStart(2, "0").repeat(32);
        };

        it("devuelve ok:true si longitud y hash coinciden", async () => {
            // Usamos un hashear que devuelve el hash esperado para esta prueba
            const hashearEsperado = async (): Promise<string> => HASH_FALSO;
            const bytes = new Uint8Array(OFERTA_VALIDA.bytes);
            const resultado = await verificarRecibido(OFERTA_VALIDA, bytes, hashearEsperado);
            expect(resultado).toEqual({ ok: true });
        });

        it("devuelve ok:false y motivo si la longitud no coincide", async () => {
            const bytesCortos = new Uint8Array(OFERTA_VALIDA.bytes - 1);
            const resultado = await verificarRecibido(OFERTA_VALIDA, bytesCortos, hashear);
            expect(resultado).toEqual({
                ok: false,
                motivo: "Bytes truncados",
            });
        });

        it("devuelve ok:false y motivo si la longitud excede", async () => {
            const bytesLargos = new Uint8Array(OFERTA_VALIDA.bytes + 1);
            const resultado = await verificarRecibido(OFERTA_VALIDA, bytesLargos, hashear);
            expect(resultado).toEqual({
                ok: false,
                motivo: "Bytes truncados",
            });
        });

        it("devuelve ok:false y motivo si el hash no coincide", async () => {
            const ofertaHashDistinto = { ...OFERTA_VALIDA, hash: HASH_FALSO_2 };
            const bytes = new Uint8Array(OFERTA_VALIDA.bytes);
            const resultado = await verificarRecibido(ofertaHashDistinto, bytes, hashear);
            expect(resultado).toEqual({
                ok: false,
                motivo: "Hash no coincide",
            });
        });
    });

    describe("pedirConfirmacion", () => {
        it("incluye el tamaño legible en MB", () => {
            const ofertaMB = { ...OFERTA_VALIDA, bytes: 50 * 1024 * 1024 };
            const resultado = pedirConfirmacion(ofertaMB, "Neurona-A");
            expect(resultado.titulo).toContain("Confirmar instalación");
            expect(resultado.texto).toContain("Neurona-A");
            expect(resultado.texto).toContain("50 MB");
            expect(resultado.texto).toContain("es-en");
        });

        it("incluye el tamaño legible en GB para tamaños grandes", () => {
            const ofertaGB = { ...OFERTA_VALIDA, bytes: 2 * 1024 * 1024 * 1024 };
            const resultado = pedirConfirmacion(ofertaGB, "Neurona-B");
            expect(resultado.texto).toContain("2 GB");
        });

        it("menciona que la instalación nunca es automática", () => {
            const resultado = pedirConfirmacion(OFERTA_VALIDA, "Neurona-C");
            expect(resultado.texto).toContain("nunca es automática");
        });

        it("usa español neutro", () => {
            const resultado = pedirConfirmacion(OFERTA_VALIDA, "Neurona-D");
            // No usar regionalismos como "ordenador", "computadora", "celular"
            expect(resultado.texto).not.toMatch(/ordenador|computadora|celular|móvil/);
        });
    });
});