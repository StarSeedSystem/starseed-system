import { describe, it, expect } from "vitest";
import {
    mediaPorVersion,
    mediaTotal,
    resenasDe,
    miResena,
    setResena,
    clearResena,
    marcarEditada,
} from "../resenas";

const PAQ = "paq-test";
const VERSION_A = "1.0.0";
const VERSION_B = "2.0.0";

function limpiar() {
    if (typeof window !== "undefined" && window.localStorage) {
        window.localStorage.removeItem("starseed.library.resenas.v1");
    }
}

function hacerMapResenas(entries: Array<{ version: string; estrellas: number; texto: string; autor: string; fecha: string }> = []): Record<string, Record<string, { version: string; estrellas: number; texto: string; autor: string; fecha: string }>> {
    const map: Record<string, Record<string, { version: string; estrellas: number; texto: string; autor: string; fecha: string }>> = {};
    map[PAQ] = {};
    for (const e of entries) {
        map[PAQ][e.version] = {
            version: e.version,
            estrellas: e.estrellas,
            texto: e.texto,
            autor: e.autor,
            fecha: e.fecha,
        };
    }
    return map;
}

describe("resenas · mediaPorVersion", () => {
    it("devuelve 0 cuando no hay reseñas para ese paquete", () => {
        limpiar();
        expect(mediaPorVersion(PAQ, VERSION_A)).toBe(0);
    });

    it("devuelve la media de estrellas para una versión", () => {
        limpiar();
        setResena(PAQ, VERSION_A, 5, "Excelente prueba", "u1");
        expect(mediaPorVersion(PAQ, VERSION_A)).toBe(5);
    });

    it("devuelve 0 cuando el paquete existe pero la versión no", () => {
        limpiar();
        setResena(PAQ, VERSION_A, 5, "Excelente", "u1");
        expect(mediaPorVersion(PAQ, VERSION_B)).toBe(0);
    });
});

describe("resenas · mediaTotal", () => {
    it("devuelve 0 cuando no hay reseñas", () => {
        limpiar();
        expect(mediaTotal()).toBe(0);
    });

    it("devuelve la media total de todas las estrellas", () => {
        limpiar();
        setResena(PAQ, VERSION_A, 5, "Excelente", "u1");
        setResena(PAQ, VERSION_B, 3, "Bien", "u2");
        expect(mediaTotal()).toBe(4);
    });
});

describe("resenas · resenasDe", () => {
    it("devuelve lista vacía cuando no hay reseñas", () => {
        limpiar();
        expect(resenasDe(PAQ, VERSION_A)).toEqual([]);
    });

    it("devuelve reseñas de un paquete sin filtrar por versión", () => {
        limpiar();
        setResena(PAQ, VERSION_A, 5, "Excelente", "u1");
        setResena(PAQ, VERSION_B, 3, "Bien", "u2");
        const todas = resenasDe(PAQ, undefined);
        expect(todas.length).toBe(2);
    });

    it("devuelve reseñas filtradas por versión", () => {
        limpiar();
        setResena(PAQ, VERSION_A, 5, "Excelente", "u1");
        setResena(PAQ, VERSION_B, 3, "Bien", "u2");
        const vA = resenasDe(PAQ, VERSION_A);
        expect(vA.length).toBe(1);
        expect(vA[0].estrellas).toBe(5);
        const vB = resenasDe(PAQ, VERSION_B);
        expect(vB.length).toBe(1);
        expect(vB[0].estrellas).toBe(3);
    });
});

describe("resenas · miResena", () => {
    it("devuelve undefined cuando no hay reseñas", () => {
        limpiar();
        expect(miResena(PAQ, VERSION_A)).toBeUndefined();
    });

    it("devuelve la reseña específica para una versión", () => {
        limpiar();
        setResena(PAQ, VERSION_A, 5, "Excelente prueba", "u1");
        const m = miResena(PAQ, VERSION_A);
        expect(m).toBeDefined();
        expect(m?.estrellas).toBe(5);
    });

    it("devuelve undefined si no hay reseña para esa versión", () => {
        limpiar();
        setResena(PAQ, VERSION_B, 3, "Bien", "u2");
        expect(miResena(PAQ, VERSION_A)).toBeUndefined();
    });
});

describe("resenas · setResena y utilidades", () => {
    it("guarda una reseña y luego la lee", () => {
        limpiar();
        setResena(PAQ, VERSION_A, 5, "Excelente prueba", "u1");
        const m = miResena(PAQ, VERSION_A);
        expect(m).toBeDefined();
        expect(m?.estrellas).toBe(5);
        expect(m?.texto).toBe("Excelente prueba");
    });

    it("marca una reseña como editada", () => {
        limpiar();
        setResena(PAQ, VERSION_A, 5, "Original", "u1");
        marcarEditada(PAQ, VERSION_A);
        const m = miResena(PAQ, VERSION_A);
        expect(m?.editada).toBe(true);
    });

    it("elimina una reseña", () => {
        limpiar();
        setResena(PAQ, VERSION_A, 5, "Original", "u1");
        clearResena(PAQ, VERSION_A);
        expect(miResena(PAQ, VERSION_A)).toBeUndefined();
        expect(mediaPorVersion(PAQ, VERSION_A)).toBe(0);
    });
});