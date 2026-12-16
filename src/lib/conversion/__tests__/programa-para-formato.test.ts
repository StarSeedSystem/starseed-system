import { describe, it, expect } from "vitest";

import { extensionDe, esFormatoConvertible, sugerirProgramas } from "../programa-para-formato";

describe("extensionDe", () => {
    it("saca el último segmento después del punto, minúsculas", () => {
        expect(extensionDe("foto.PSD")).toBe("psd");
        expect(extensionDe("archivo.tar.gz")).toBe("gz");
        expect(extensionDe("documento")).toBe("");
        expect(extensionDe("")).toBe("");
        expect(extensionDe(".hidden")).toBe("hidden");
    });
});

describe("esFormatoConvertible", () => {
    it("devuelve true para extensiones conocidas", () => {
        expect(esFormatoConvertible("psd")).toBe(true);
        expect(esFormatoConvertible("mkv")).toBe(true);
        expect(esFormatoConvertible("md")).toBe(true);
        expect(esFormatoConvertible("pdf")).toBe(true);
    });

    it("devuelve false para extensiones desconocidas", () => {
        expect(esFormatoConvertible("xyz")).toBe(false);
        expect(esFormatoConvertible("abc")).toBe(false);
    });
});

describe("sugerirProgramas", () => {
    it("devuelve conocido=true y al menos 2 programas para PSD en Windows", () => {
        const resultado = sugerirProgramas("foto.PSD", "windows");
        expect(resultado.conocido).toBe(true);
        expect(resultado.descripcion).toBe("Archivo de imagen Photoshop");
        expect(resultado.programas.length).toBeGreaterThanOrEqual(2);
        expect(resultado.programas.some((p) => p.nombre === "GIMP" && p.libre)).toBe(true);
        expect(resultado.programas.some((p) => p.nombre === "Photoshop" && !p.libre)).toBe(true);
    });

    it("filtra por plataforma ios, quitando los de escritorio", () => {
        const resultado = sugerirProgramas("archivo.svg", "ios");
        expect(resultado.conocido).toBe(true);
        expect(resultado.programas.every((p) => p.plataformas.includes("ios"))).toBe(true);
    });

    it("devuelve conocido=false y programa vacío para extensión desconocida", () => {
        const resultado = sugerirProgramas("archivo.garbage", "windows");
        expect(resultado.conocido).toBe(false);
        expect(resultado.programas).toEqual([]);
        expect(resultado.descripcion).toBe("Formato sin programa conocido; puedes guardarlo tal cual.");
    });

    it("ordena los programas dejando los libres primero", () => {
        const resultado = sugerirProgramas("foto.PSD", "windows");
        expect(resultado.conocido).toBe(true);
        const libres = resultado.programas.filter((p) => p.libre);
        const noLibres = resultado.programas.filter((p) => !p.libre);
        expect(libres.length).toBeGreaterThan(0);
        expect(noLibres.length).toBeGreaterThan(0);
        // Los libres deben aparecer antes que los no libres
        const primerNoLibre = resultado.programas.findIndex((p) => !p.libre);
        const todosLosLibresAntes = resultado.programas.slice(0, primerNoLibre).every((p) => p.libre);
        expect(todosLosLibresAntes).toBe(true);
    });

    it("usa la extensión correcta para .tar.gz", () => {
        const resultado = sugerirProgramas("archivo.tar.gz", "linux");
        expect(resultado.extension).toBe("gz");
    });
});