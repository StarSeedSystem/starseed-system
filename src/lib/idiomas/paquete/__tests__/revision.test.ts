import { describe, it, expect } from "vitest";
import {
    pendientes,
    marcarRevisada,
    marcarVariasRevisadas,
    editarYRevisar,
    marcadoresDe,
    avance,
    puedeCompartirComoRevisado,
} from "../revision";
import type { PaqueteIdioma, Revisado } from "../formato";

function paqueteBase(entradas: Record<string, string>, revisado: Revisado = { estado: "automatico" }): PaqueteIdioma {
    return {
        formato: "starseed-idioma",
        version: 1,
        codigo: "es-MX",
        nombre: "Español (México)",
        dir: "ltr",
        autor: { nombre: "Test" },
        creado: "2024-01-01T00:00:00.000Z",
        revisado,
        licencia: "MIT",
        base: "es",
        entradas,
        hash: "abc123",
    };
}

describe("marcadoresDe", () => {
    it("extrae marcadores {nombre}, %s, {{x}} ordenados y sin repetir", () => {
        expect(marcadoresDe("Hola {n}, {n} y %s")).toEqual(["%s", "{n}"]);
        expect(marcadoresDe("{{a}} y {b} y %s")).toEqual(["%s", "{{a}}", "{b}"]);
        expect(marcadoresDe("sin marcadores")).toEqual([]);
    });
});

describe("pendientes", () => {
    it("devuelve claves con estado automatico o sin revisión", () => {
        const p = paqueteBase({
            a: "uno",
            b: "dos",
            c: "tres",
        });
        expect(pendientes(p)).toEqual(["a", "b", "c"]);
    });

    it("excluye claves ya revisadas", () => {
        const p = paqueteBase({
            a: "uno",
            b: "dos",
        }, { estado: "revisado", por: "Ana", fecha: "2024-01-01T00:00:00.000Z" });
        expect(pendientes(p)).toEqual([]);
    });

    it("orden alfabético", () => {
        const p = paqueteBase({ z: "1", a: "2", m: "3" });
        expect(pendientes(p)).toEqual(["a", "m", "z"]);
    });
});

describe("marcarRevisada", () => {
    it("marca una clave como revisada sin mutar el original", () => {
        const p = paqueteBase({ a: "uno", b: "dos" });
        const nuevo = marcarRevisada(p, "a", "Ana", 1704067200000);
        expect(nuevo.entradas.a).toBe("uno");
        expect(nuevo.revisado).toEqual({ estado: "revisado", por: "Ana", fecha: "2024-01-01T00:00:00.000Z" });
        expect(p.revisado.estado).toBe("automatico");
    });

    it("clave inexistente devuelve el paquete igual", () => {
        const p = paqueteBase({ a: "uno" });
        const nuevo = marcarRevisada(p, "inexistente", "Ana", 1704067200000);
        expect(nuevo).toBe(p);
    });

    it("por longitud 1..60", () => {
        const p = paqueteBase({ a: "uno" });
        const largo = "a".repeat(61);
        expect(() => marcarRevisada(p, "a", largo, 1704067200000)).toThrow();
    });
});

describe("marcarVariasRevisadas", () => {
    it("marca varias claves de una vez", () => {
        const p = paqueteBase({ a: "1", b: "2", c: "3" });
        const nuevo = marcarVariasRevisadas(p, ["a", "c"], "Ana", 1704067200000);
        expect(nuevo.revisado.estado).toBe("revisado");
        expect(pendientes(nuevo)).toEqual(["b"]);
    });

    it("claves inexistentes se ignoran", () => {
        const p = paqueteBase({ a: "1" });
        const nuevo = marcarVariasRevisadas(p, ["a", "x"], "Ana", 1704067200000);
        expect(pendientes(nuevo)).toEqual([]);
    });
});

describe("editarYRevisar", () => {
    it("cambia el texto y lo marca revisado", () => {
        const p = paqueteBase({ saludo: "Hola {nombre}" });
        const nuevo = editarYRevisar(p, "saludo", "Hola {nombre}, bienvenido", "Ana", 1704067200000);
        expect(nuevo.entradas.saludo).toBe("Hola {nombre}, bienvenido");
        expect(nuevo.revisado).toEqual({ estado: "revisado", por: "Ana", fecha: "2024-01-01T00:00:00.000Z" });
    });

    it("lanza si faltan marcadores", () => {
        const p = paqueteBase({ saludo: "Hola {nombre}" });
        expect(() => editarYRevisar(p, "saludo", "Hola mundo", "Ana", 1704067200000))
            .toThrow("Los marcadores no coinciden: se esperaba {nombre}");
    });

    it("lanza si sobran marcadores", () => {
        const p = paqueteBase({ saludo: "Hola" });
        expect(() => editarYRevisar(p, "saludo", "Hola {extra}", "Ana", 1704067200000))
            .toThrow("Los marcadores no coinciden: sobran {extra}");
    });

    it("clave inexistente no cambia nada", () => {
        const p = paqueteBase({ a: "1" });
        const nuevo = editarYRevisar(p, "x", "nuevo", "Ana", 1704067200000);
        expect(nuevo).toBe(p);
    });

    it("si ya estaba revisado por otro y el texto cambia, vuelve a automatico", () => {
        const p = paqueteBase({ saludo: "Hola {n}" }, { estado: "revisado", por: "Ana", fecha: "2024-01-01T00:00:00.000Z" });
        const nuevo = editarYRevisar(p, "saludo", "Hola {n}, que tal", "Bob", 1704067200000);
        expect(nuevo.revisado.estado).toBe("automatico");
    });

    it("si ya estaba revisado por otro y el texto NO cambia, se queda revisado", () => {
        const p = paqueteBase({ saludo: "Hola {n}" }, { estado: "revisado", por: "Ana", fecha: "2024-01-01T00:00:00.000Z" });
        const nuevo = editarYRevisar(p, "saludo", "Hola {n}", "Bob", 1704067200000);
        expect(nuevo.revisado.estado).toBe("revisado");
        expect(nuevo.revisado.por).toBe("Ana");
    });
});

describe("avance", () => {
    it("cuenta total, revisadas y porcentaje", () => {
        const p = paqueteBase({ a: "1", b: "2", c: "3" }, { estado: "revisado" });
        expect(avance(p)).toEqual({ total: 3, revisadas: 3, porcentaje: 100 });
    });

    it("porcentaje redondeado 0..100", () => {
        const p = paqueteBase({ a: "1", b: "2", c: "3" });
        expect(avance(p)).toEqual({ total: 3, revisadas: 0, porcentaje: 0 });
    });

    it("total 0 → porcentaje 0", () => {
        const p = paqueteBase({});
        expect(avance(p)).toEqual({ total: 0, revisadas: 0, porcentaje: 0 });
    });
});

describe("puedeCompartirComoRevisado", () => {
    it("true si avance >= umbral", () => {
        const p = paqueteBase({ a: "1", b: "2" }, { estado: "revisado" });
        expect(puedeCompartirComoRevisado(p, 100)).toBe(true);
        expect(puedeCompartirComoRevisado(p, 50)).toBe(true);
    });

    it("false si avance < umbral", () => {
        const p = paqueteBase({ a: "1", b: "2" });
        expect(puedeCompartirComoRevisado(p, 100)).toBe(false);
        expect(puedeCompartirComoRevisado(p, 51)).toBe(false);
    });
});