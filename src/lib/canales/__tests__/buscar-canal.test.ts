import { describe, expect, it } from "vitest";
import {
    TOPE_COINCIDENCIAS,
    TOPE_CONSULTA,
    normalizarConsulta,
    Coincidencia,
    parsearGrep,
    agruparPorArchivo,
    resaltar,
} from "../buscar-canal";

describe("TOPE_COINCIDENCIAS y TOPE_CONSULTA", () => {
    it("define los límites correctos", () => {
        expect(TOPE_COINCIDENCIAS).toBe(50);
        expect(TOPE_CONSULTA).toBe(80);
    });
});

describe("normalizarConsulta", () => {
    it("devuelve null para valores no texto", () => {
        expect(normalizarConsulta(null)).toBe(null);
        expect(normalizarConsulta(undefined)).toBe(null);
        expect(normalizarConsulta(123)).toBe(null);
        expect(normalizarConsulta(["a", "b"])).toBe(null);
        expect(normalizarConsulta({ a: 1 })).toBe(null);
    });

    it("devuelve null para texto vacío o con espacios solamente", () => {
        expect(normalizarConsulta("")).toBe(null);
        expect(normalizarConsulta("   ")).toBe(null);
        expect(normalizarConsulta("\t\n")).toBe(null);
    });

    it("devuelve null para texto muy corto o muy largo", () => {
        expect(normalizarConsulta("a")).toBe(null);
        expect(normalizarConsulta("a ".repeat(80))).toBe(null);
    });

    it("acepta texto de longitud mínima 2", () => {
        expect(normalizarConsulta("ab")).toBe("ab");
        expect(normalizarConsulta("  ab  ")).toBe("ab");
    });

    it("devuelve null para texto con caracteres de control o NUL", () => {
        expect(normalizarConsulta("test\0value")).toBe(null);
        expect(normalizarConsulta("test\nvalue")).toBe(null);
        expect(normalizarConsulta("test\tvalue")).toBe(null);
    });

    it("normaliza texto válido recortando espacios", () => {
        expect(normalizarConsulta("  hola  ")).toBe("hola");
        expect(normalizarConsulta("  buscar algo  ")).toBe("buscar algo");
    });
});

describe("parsearGrep", () => {
    it("parsea líneas correctas del formato ruta: número: texto", () => {
        const salida = "memory/state.md:10:const x = 1;\nmemory/other.txt:5:def foo() {}";
        const result = parsearGrep(salida, "principal");
        expect(result).toHaveLength(2);
        expect(result[0]).toEqual({
            ruta: "memory/state.md",
            linea: 10,
            texto: "memory/state.md:10:const x = 1;",
        });
        expect(result[1]).toEqual({
            ruta: "memory/other.txt",
            linea: 5,
            texto: "memory/other.txt:5:def foo() {}",
        });
    });

    it("descarta líneas mal formadas", () => {
        const salida = "linea sin dos puntos\nmemory/valid.md:10:algo\n otra mala";
        const result = parsearGrep(salida, "principal");
        expect(result).toHaveLength(1);
        expect(result[0].ruta).toBe("memory/valid.md");
    });

    it("descarta rutas de otro canal", () => {
        const salida = "memory/state.md:10:algo\nscripts/puente/x.py:5:def foo";
        const result = parsearGrep(salida, "principal");
        expect(result).toHaveLength(1);
        expect(result[0].ruta).toBe("memory/state.md");
    });

    it("descarta archivos con nombres prohibidos", () => {
        const salida = "memory/.env:10:SECRET=1\nmemory/.git/config:1:entry\nmemory/state.md:10:algo";
        const result = parsearGrep(salida, "principal");
        expect(result).toHaveLength(1);
        expect(result[0].ruta).toBe("memory/state.md");
    });

    it("recorta texto a 200 caracteres y quita tabuladores", () => {
        const largo = "a".repeat(300);
        const salida = `memory/state.md:10:${largo}`;
        const result = parsearGrep(salida, "principal");
        expect(result[0].texto.length).toBe(200);
    });

    it("corta coincidencias en TOPE_COINCIDENCIAS", () => {
        const lineas = Array.from({ length: 60 }, (_, i) => `memory/state.md:10:linea ${i}`);
        const salida = lineas.join("\n");
        const result = parsearGrep(salida, "principal");
        expect(result).toHaveLength(TOPE_COINCIDENCIAS);
    });
});

describe("agruparPorArchivo", () => {
    it("agrupa coincidencias por ruta conservando el orden de aparición", () => {
        const coincidencias: Coincidencia[] = [
            { ruta: "a.ts", linea: 1, texto: "1" },
            { ruta: "b.ts", linea: 1, texto: "2" },
            { ruta: "a.ts", linea: 2, texto: "3" },
        ];
        const result = agruparPorArchivo(coincidencias);
        expect(result).toHaveLength(2);
        expect(result[0]).toEqual({
            ruta: "a.ts",
            coincidencias: [
                { ruta: "a.ts", linea: 1, texto: "1" },
                { ruta: "a.ts", linea: 2, texto: "3" },
            ],
        });
        expect(result[1]).toEqual({
            ruta: "b.ts",
            coincidencias: [{ ruta: "b.ts", linea: 1, texto: "2" }],
        });
    });

    it("devuelve vacío para lista vacía", () => {
        expect(agruparPorArchivo([])).toEqual([]);
    });
});

describe("resaltar", () => {
    it("resalta coincidencias sin distinguir mayúsculas", () => {
        const result = resaltar("Hola hola", "ola");
        expect(result).toHaveLength(5);
        expect(result[0]).toEqual({ texto: "H", resaltado: false });
        expect(result[1]).toEqual({ texto: "ola", resaltado: true });
        expect(result[2]).toEqual({ texto: " h", resaltado: false });
        expect(result[3]).toEqual({ texto: "ola", resaltado: true });
        expect(result[4]).toEqual({ texto: "", resaltado: false });
    });

    it("la concatenación de textos da el original", () => {
        const original = "Hola hola";
        const resultados = resaltar("Hola hola", "ola");
        const concatenado = resultados.map((r) => r.texto).join("");
        expect(concatenado).toBe(original);
    });

    it("maneja sin coincidencias", () => {
        const result = resaltar("hola mundo", "xyz");
        expect(result).toHaveLength(1);
        expect(result[0]).toEqual({ texto: "hola mundo", resaltado: false });
    });

    it("no usa regex: interpreta caracteres especiales literales", () => {
        const result = resaltar("a.b", ".");
        expect(result).toHaveLength(3);
        expect(result[1]).toEqual({ texto: ".", resaltado: true });
    });
});