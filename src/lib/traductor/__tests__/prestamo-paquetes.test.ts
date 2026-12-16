import { describe, it, expect } from "vitest";
import {
    OfertaPaquete,
    leerOferta,
    coincideConCatalogo,
    necesitoPaquete,
    verificarRecibido,
    pedirConfirmacion,
} from "../prestamo-paquetes";

const CATALOGO_FIRMADO = [
    {
        id: "opus-mt-es-en",
        par: "es-en",
        hash: "a".repeat(64),
        bytes: 60_000_000,
        version: "1.0.0",
    },
    {
        id: "opus-mt-en-es",
        par: "en-es",
        hash: "b".repeat(64),
        bytes: 60_000_000,
        version: "1.0.0",
    },
] as const;

const OFERTA_VALIDA: OfertaPaquete = {
    v: 1,
    k: "paquete-traductor",
    id: "opus-mt-es-en",
    par: "es-en",
    bytes: 60_000_000,
    hash: "a".repeat(64),
    version: "1.0.0",
};

async function hashFalso(bytes: Uint8Array): Promise<string> {
    return "a".repeat(64);
}

async function hashDistinto(bytes: Uint8Array): Promise<string> {
    return "b".repeat(64);
}

describe("leerOferta", () => {
    it("devuelve la oferta si es válida", () => {
        const resultado = leerOferta(OFERTA_VALIDA);
        expect(resultado).not.toBeNull();
        expect(resultado?.id).toBe("opus-mt-es-en");
    });

    it("devuelve null si falta el campo v", () => {
        const { v: _v, ...resto } = OFERTA_VALIDA;
        expect(leerOferta(resto)).toBeNull();
    });

    it("devuelve null si v no es 1", () => {
        expect(leerOferta({ ...OFERTA_VALIDA, v: 2 })).toBeNull();
    });

    it("devuelve null si k no es paquete-traductor", () => {
        expect(leerOferta({ ...OFERTA_VALIDA, k: "otro" })).toBeNull();
    });

    it("devuelve null si par no tiene formato xx-yy", () => {
        expect(leerOferta({ ...OFERTA_VALIDA, par: "es" })).toBeNull();
        expect(leerOferta({ ...OFERTA_VALIDA, par: "es-en-fr" })).toBeNull();
        expect(leerOferta({ ...OFERTA_VALIDA, par: "es_en" })).toBeNull();
    });

    it("devuelve null si bytes no está en rango 1..8 GiB", () => {
        expect(leerOferta({ ...OFERTA_VALIDA, bytes: 0 })).toBeNull();
        expect(leerOferta({ ...OFERTA_VALIDA, bytes: 9_000_000_000 })).toBeNull();
        expect(leerOferta({ ...OFERTA_VALIDA, bytes: -1 })).toBeNull();
        expect(leerOferta({ ...OFERTA_VALIDA, bytes: 1.5 })).toBeNull();
    });

    it("devuelve null si hash no es hex de 64 caracteres", () => {
        expect(leerOferta({ ...OFERTA_VALIDA, hash: "a".repeat(63) })).toBeNull();
        expect(leerOferta({ ...OFERTA_VALIDA, hash: "a".repeat(65) })).toBeNull();
        expect(leerOferta({ ...OFERTA_VALIDA, hash: "g".repeat(64) })).toBeNull();
        expect(leerOferta({ ...OFERTA_VALIDA, hash: "A".repeat(64) })).toBeNull();
    });

    it("devuelve null si id o version no son strings", () => {
        expect(leerOferta({ ...OFERTA_VALIDA, id: 123 })).toBeNull();
        expect(leerOferta({ ...OFERTA_VALIDA, version: 1 })).toBeNull();
    });
});

describe("coincideConCatalogo", () => {
    it("devuelve ok true si coincide exacto con catálogo", () => {
        const resultado = coincideConCatalogo(OFERTA_VALIDA, CATALOGO_FIRMADO);
        expect(resultado.ok).toBe(true);
    });

    it("devuelve motivo si id no coincide", () => {
        const oferta = { ...OFERTA_VALIDA, id: "otro-id" };
        const resultado = coincideConCatalogo(oferta, CATALOGO_FIRMADO);
        expect(resultado.ok).toBe(false);
        expect(resultado.motivo).toBe("No coincide con el catálogo verificado");
    });

    it("devuelve motivo si par no coincide", () => {
        const oferta = { ...OFERTA_VALIDA, par: "en-es" };
        const resultado = coincideConCatalogo(oferta, CATALOGO_FIRMADO);
        expect(resultado.ok).toBe(false);
        expect(resultado.motivo).toBe("No coincide con el catálogo verificado");
    });

    it("devuelve motivo si hash no coincide", () => {
        const oferta = { ...OFERTA_VALIDA, hash: "b".repeat(64) };
        const resultado = coincideConCatalogo(oferta, CATALOGO_FIRMADO);
        expect(resultado.ok).toBe(false);
        expect(resultado.motivo).toBe("No coincide con el catálogo verificado");
    });

    it("devuelve motivo si bytes no coincide", () => {
        const oferta = { ...OFERTA_VALIDA, bytes: 60_000_001 };
        const resultado = coincideConCatalogo(oferta, CATALOGO_FIRMADO);
        expect(resultado.ok).toBe(false);
        expect(resultado.motivo).toBe("No coincide con el catálogo verificado");
    });

    it("devuelve motivo si version no coincide", () => {
        const oferta = { ...OFERTA_VALIDA, version: "2.0.0" };
        const resultado = coincideConCatalogo(oferta, CATALOGO_FIRMADO);
        expect(resultado.ok).toBe(false);
        expect(resultado.motivo).toBe("No coincide con el catálogo verificado");
    });

    it("devuelve motivo si catálogo está vacío", () => {
        const resultado = coincideConCatalogo(OFERTA_VALIDA, []);
        expect(resultado.ok).toBe(false);
        expect(resultado.motivo).toBe("No coincide con el catálogo verificado");
    });
});

describe("necesitoPaquete", () => {
    const ENTRADA_INSTALADA = {
        id: "opus-mt-es-en",
        par: "es-en",
        bytes: 60_000_000,
        hash: "a".repeat(64),
        version: "1.0.0",
        instaladoEn: Date.now(),
    };

    it("devuelve false si ya está instalada la misma versión y hash", () => {
        expect(necesitoPaquete(OFERTA_VALIDA, [ENTRADA_INSTALADA])).toBe(false);
    });

    it("devuelve false si hay versión más nueva con mismo hash", () => {
        const entradaNueva = { ...ENTRADA_INSTALADA, version: "1.1.0" };
        expect(necesitoPaquete(OFERTA_VALIDA, [entradaNueva])).toBe(false);
    });

    it("devuelve true si no está instalado", () => {
        expect(necesitoPaquete(OFERTA_VALIDA, [])).toBe(true);
    });

    it("devuelve true si hash es distinto aunque versión sea igual", () => {
        const entradaDistinta = { ...ENTRADA_INSTALADA, hash: "b".repeat(64) };
        expect(necesitoPaquete(OFERTA_VALIDA, [entradaDistinta])).toBe(true);
    });

    it("devuelve true si versión instalada es más antigua", () => {
        const entradaAntigua = { ...ENTRADA_INSTALADA, version: "0.9.0" };
        expect(necesitoPaquete(OFERTA_VALIDA, [entradaAntigua])).toBe(true);
    });
});

describe("verificarRecibido", () => {
    it("devuelve ok true si bytes y hash coinciden", async () => {
        const bytes = new Uint8Array(60_000_000);
        const resultado = await verificarRecibido(OFERTA_VALIDA, bytes, hashFalso);
        expect(resultado.ok).toBe(true);
    });

    it("devuelve motivo si longitud no coincide", async () => {
        const bytes = new Uint8Array(60_000_000 - 1);
        const resultado = await verificarRecibido(OFERTA_VALIDA, bytes, hashFalso);
        expect(resultado.ok).toBe(false);
        expect(resultado.motivo).toContain("Longitud");
    });

    it("devuelve motivo si hash no coincide", async () => {
        const bytes = new Uint8Array(60_000_000);
        const resultado = await verificarRecibido(OFERTA_VALIDA, bytes, hashDistinto);
        expect(resultado.ok).toBe(false);
        expect(resultado.motivo).toContain("Hash");
    });
});

describe("pedirConfirmacion", () => {
    it("incluye el tamaño en MB/GB legible", () => {
        const resultado = pedirConfirmacion(OFERTA_VALIDA, "Neurona-A");
        expect(resultado.titulo).toContain("Instalar");
        expect(resultado.texto).toContain("Neurona-A");
        expect(resultado.texto).toContain("opus-mt-es-en");
        expect(resultado.texto).toContain("es-en");
        expect(resultado.texto).toMatch(/(\d+[.,]?\d*\s*(MB|GB))/);
    });

    it("muestra GB para tamaños grandes", () => {
        const ofertaGrande = { ...OFERTA_VALIDA, bytes: 2_500_000_000 };
        const resultado = pedirConfirmacion(ofertaGrande, "Neurona-B");
        expect(resultado.texto).toMatch(/\d+[.,]?\d*\s*GB/);
    });

    it("muestra MB para tamaños pequeños", () => {
        const ofertaPequeña = { ...OFERTA_VALIDA, bytes: 50_000_000 };
        const resultado = pedirConfirmacion(ofertaPequeña, "Neurona-C");
        expect(resultado.texto).toMatch(/\d+[.,]?\d*\s*MB/);
    });
});