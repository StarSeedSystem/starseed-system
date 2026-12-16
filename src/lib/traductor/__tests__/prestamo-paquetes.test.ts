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

const CATALOGO_VALIDO = [
    {
        id: "pkg-es-en-1",
        par: "es-en",
        hash: "a".repeat(64),
        bytes: 60_000_000,
        version: "1.0.0",
    },
    {
        id: "pkg-en-es-1",
        par: "en-es",
        hash: "b".repeat(64),
        bytes: 60_000_000,
        version: "1.0.0",
    },
] as const;

const OFERTA_VALIDA: OfertaPaquete = {
    v: 1,
    k: "paquete-traductor",
    id: "pkg-es-en-1",
    par: "es-en",
    bytes: 60_000_000,
    hash: "a".repeat(64),
    version: "1.0.0",
};

const ENTRADA_INSTALADA: EntradaPaquete = {
    id: "pkg-es-en-1",
    par: "es-en",
    bytes: 60_000_000,
    hash: "a".repeat(64),
    version: "1.0.0",
    instaladoEn: Date.now(),
};

const HASH_FALSO = "c".repeat(64);
const BYTES_FALSOS = new Uint8Array(60_000_000);

async function hashearFalso(_bytes: Uint8Array): Promise<string> {
    return HASH_FALSO;
}

describe("prestamo-paquetes", () => {
    describe("leerOferta", () => {
        it("devuelve la oferta si es válida", () => {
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
            expect(leerOferta({ ...OFERTA_VALIDA, par: "es_en" })).toBeNull();
        });

        it("devuelve null si bytes no es entero 1..8 GiB", () => {
            expect(leerOferta({ ...OFERTA_VALIDA, bytes: 0 })).toBeNull();
            expect(leerOferta({ ...OFERTA_VALIDA, bytes: -1 })).toBeNull();
            expect(leerOferta({ ...OFERTA_VALIDA, bytes: 8_589_934_593 })).toBeNull(); // > 8 GiB
            expect(leerOferta({ ...OFERTA_VALIDA, bytes: 1.5 })).toBeNull();
        });

        it("devuelve null si hash no es hex de 64 caracteres", () => {
            expect(leerOferta({ ...OFERTA_VALIDA, hash: "abc" })).toBeNull();
            expect(leerOferta({ ...OFERTA_VALIDA, hash: "g".repeat(64) })).toBeNull();
            expect(leerOferta({ ...OFERTA_VALIDA, hash: "a".repeat(63) })).toBeNull();
            expect(leerOferta({ ...OFERTA_VALIDA, hash: "a".repeat(65) })).toBeNull();
        });

        it("devuelve null si version no es string", () => {
            expect(leerOferta({ ...OFERTA_VALIDA, version: 1 })).toBeNull();
        });

        it("devuelve null para null o undefined", () => {
            expect(leerOferta(null)).toBeNull();
            expect(leerOferta(undefined)).toBeNull();
            expect(leerOferta("string")).toBeNull();
            expect(leerOferta(123)).toBeNull();
        });
    });

    describe("coincideConCatalogo", () => {
        it("devuelve ok:true si coincide exactamente con entrada del catálogo", () => {
            const resultado = coincideConCatalogo(OFERTA_VALIDA, CATALOGO_VALIDO);
            expect(resultado).toEqual({ ok: true });
        });

        it("devuelve ok:false y motivo si id no coincide", () => {
            const resultado = coincideConCatalogo(
                { ...OFERTA_VALIDA, id: "otro-id" },
                CATALOGO_VALIDO
            );
            expect(resultado).toEqual({ ok: false, motivo: "No coincide con el catálogo verificado" });
        });

        it("devuelve ok:false y motivo si par no coincide", () => {
            const resultado = coincideConCatalogo(
                { ...OFERTA_VALIDA, par: "fr-en" },
                CATALOGO_VALIDO
            );
            expect(resultado).toEqual({ ok: false, motivo: "No coincide con el catálogo verificado" });
        });

        it("devuelve ok:false y motivo si hash no coincide", () => {
            const resultado = coincideConCatalogo(
                { ...OFERTA_VALIDA, hash: "b".repeat(64) },
                CATALOGO_VALIDO
            );
            expect(resultado).toEqual({ ok: false, motivo: "No coincide con el catálogo verificado" });
        });

        it("devuelve ok:false y motivo si bytes no coincide", () => {
            const resultado = coincideConCatalogo(
                { ...OFERTA_VALIDA, bytes: 50_000_000 },
                CATALOGO_VALIDO
            );
            expect(resultado).toEqual({ ok: false, motivo: "No coincide con el catálogo verificado" });
        });

        it("devuelve ok:false y motivo si version no coincide", () => {
            const resultado = coincideConCatalogo(
                { ...OFERTA_VALIDA, version: "2.0.0" },
                CATALOGO_VALIDO
            );
            expect(resultado).toEqual({ ok: false, motivo: "No coincide con el catálogo verificado" });
        });

        it("devuelve ok:false si catálogo está vacío", () => {
            const resultado = coincideConCatalogo(OFERTA_VALIDA, []);
            expect(resultado).toEqual({ ok: false, motivo: "No coincide con el catálogo verificado" });
        });
    });

    describe("necesitoPaquete", () => {
        it("devuelve false si ya está instalado con misma versión y hash", () => {
            const resultado = necesitoPaquete(OFERTA_VALIDA, [ENTRADA_INSTALADA]);
            expect(resultado).toBe(false);
        });

        it("devuelve false si hay versión más nueva con mismo hash", () => {
            const entradaNueva: EntradaPaquete = {
                ...ENTRADA_INSTALADA,
                version: "2.0.0",
            };
            const resultado = necesitoPaquete(OFERTA_VALIDA, [entradaNueva]);
            expect(resultado).toBe(false);
        });

        it("devuelve true si no está instalado", () => {
            const resultado = necesitoPaquete(OFERTA_VALIDA, []);
            expect(resultado).toBe(true);
        });

        it("devuelve true si está instalado pero con hash distinto", () => {
            const entradaDistinta: EntradaPaquete = {
                ...ENTRADA_INSTALADA,
                hash: "b".repeat(64),
            };
            const resultado = necesitoPaquete(OFERTA_VALIDA, [entradaDistinta]);
            expect(resultado).toBe(true);
        });

        it("devuelve true si está instalado pero versión más antigua con hash distinto", () => {
            const entradaAntigua: EntradaPaquete = {
                ...ENTRADA_INSTALADA,
                version: "0.9.0",
                hash: "b".repeat(64),
            };
            const resultado = necesitoPaquete(OFERTA_VALIDA, [entradaAntigua]);
            expect(resultado).toBe(true);
        });
    });

    describe("verificarRecibido", () => {
        it("devuelve ok:true si longitud y hash coinciden", async () => {
            const bytesValidos = new Uint8Array(OFERTA_VALIDA.bytes);
            const hashear = async (_b: Uint8Array) => OFERTA_VALIDA.hash;
            const resultado = await verificarRecibido(OFERTA_VALIDA, bytesValidos, hashear);
            expect(resultado).toEqual({ ok: true });
        });

        it("devuelve ok:false y motivo si longitud no coincide", async () => {
            const bytesCortos = new Uint8Array(OFERTA_VALIDA.bytes - 1);
            const hashear = async (_b: Uint8Array) => OFERTA_VALIDA.hash;
            const resultado = await verificarRecibido(OFERTA_VALIDA, bytesCortos, hashear);
            expect(resultado).toEqual({ ok: false, motivo: "Longitud de bytes no coincide con la oferta" });
        });

        it("devuelve ok:false y motivo si hash no coincide", async () => {
            const bytesValidos = new Uint8Array(OFERTA_VALIDA.bytes);
            const hashear = async (_b: Uint8Array) => "d".repeat(64);
            const resultado = await verificarRecibido(OFERTA_VALIDA, bytesValidos, hashear);
            expect(resultado).toEqual({ ok: false, motivo: "Hash no coincide con la oferta" });
        });
    });

    describe("pedirConfirmacion", () => {
        it("incluye el par de idiomas", () => {
            const { titulo, texto } = pedirConfirmacion(OFERTA_VALIDA, "Neurona-A");
            expect(titulo).toContain("es-en");
            expect(texto).toContain("es-en");
        });

        it("incluye el nombre del remitente", () => {
            const { texto } = pedirConfirmacion(OFERTA_VALIDA, "Neurona-A");
            expect(texto).toContain("Neurona-A");
        });

        it("incluye tamaño legible en MB", () => {
            const ofertaMB = { ...OFERTA_VALIDA, bytes: 60_000_000 }; // ~60 MB
            const { texto } = pedirConfirmacion(ofertaMB, "Neurona-A");
            expect(texto).toContain("MB");
        });

        it("incluye tamaño legible en GB para paquetes grandes", () => {
            const ofertaGB = { ...OFERTA_VALIDA, bytes: 2_000_000_000 }; // ~2 GB
            const { texto } = pedirConfirmacion(ofertaGB, "Neurona-A");
            expect(texto).toContain("GB");
        });

        it("menciona que la instalación nunca es automática", () => {
            const { texto } = pedirConfirmacion(OFERTA_VALIDA, "Neurona-A");
            expect(texto.toLowerCase()).toContain("nunca");
            expect(texto.toLowerCase()).toContain("automática");
        });

        it("texto en español neutro", () => {
            const { titulo, texto } = pedirConfirmacion(OFERTA_VALIDA, "Neurona-A");
            expect(titulo).not.toMatch(/[áéíóúü]/); // sin acentos en títulos técnicos
            expect(texto).toMatch(/[áéíóúüñ]/); // con acentos en texto explicativo
        });
    });
});