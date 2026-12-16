import { describe, it, expect } from "vitest";

import { extensionDe, esFormatoConvertible, sugerirProgramas } from "../programa-para-formato";

describe("extensionDe", () => {
    it("devuelve la extensión última después del último punto en minúsculas", () => {
        expect(extensionDe("foto.PSD")).toBe("psd");
        expect(extensionDe("documento.md")).toBe("md");
        expect(extensionDe("archivo.tar.gz")).toBe("gz");
    });

    it("devuelve cadena vacía si no hay extensión", () => {
        expect(extensionDe("archivo")).toBe("");
        expect(extensionDe(".hidden")).toBe("");
    });

    it("funciona con nombres que tienen múltiples puntos", () => {
        expect(extensionDe("backup.fichero.tar.gz")).toBe("gz");
        expect(extensionDe("image.2024.png")).toBe("png");
    });
});

describe("esFormatoConvertible", () => {
    it("devuelve true para extensiones conocidas", () => {
        expect(esFormatoConvertible("psd")).toBe(true);
        expect(esFormatoConvertible("svg")).toBe(true);
        expect(esFormatoConvertible("md")).toBe(true);
        expect(esFormatoConvertible("mkv")).toBe(true);
    });

    it("devuelve false para extensiones desconocidas", () => {
        expect(esFormatoConvertible("xyz")).toBe(false);
        expect(esFormatoConvertible("abc")).toBe(false);
        expect(esFormatoConvertible("")).toBe(false);
    });
});

describe("sugerirProgramas", () => {
    it("devuelve programas para una extensión conocida en plataforma windows", () => {
        const resultado = sugerirProgramas("foto.PSD", "windows");
        expect(resultado.conocido).toBe(true);
        expect(resultado.descripcion).toBe("Archivo de imagen Photoshop");
        expect(resultado.programas.length).toBeGreaterThan(0);
        expect(resultado.programas.some((p) => p.nombre === "Photoshop")).toBe(true);
        expect(resultado.extension).toBe("psd");
        expect(resultado.puedeConvertirseEnFilee).toBe(true);
    });

    it("filtra por plataforma ios, quitando programas de escritorio", () => {
        const resultado = sugerirProgramas("foto.PSD", "ios");
        expect(resultado.conocido).toBe(true);
        expect(resultado.programas.length).toBe(0);
    });

    it("devuelve conocido=false y programa vacío para extensión desconocida", () => {
        const resultado = sugerirProgramas("archivo.xyz", "windows");
        expect(resultado.conocido).toBe(false);
        expect(resultado.descripcion).toBe("Formato sin programa conocido; puedes guardarlo tal cual.");
        expect(resultado.programas).toEqual([]);
        expect(resultado.extension).toBe("xyz");
        expect(resultado.puedeConvertirseEnFilee).toBe(false);
    });

    it("devuelve descripción por defecto para extensión desconocida en cualquier plataforma", () => {
        const resultado = sugerirProgramas("documento.tar.gz", "android");
        expect(resultado.conocido).toBe(false);
        expect(resultado.descripcion).toBe("Formato sin programa conocido; puedes guardarlo tal cual.");
        expect(resultado.programas).toEqual([]);
        expect(resultado.extension).toBe("gz");
    });

    it("usa sólo programas libres cuando hay opción en plataforma linux", () => {
        const resultado = sugerirProgramas("documento.md", "linux");
        expect(resultado.conocido).toBe(true);
        expect(resultado.programas.every((p) => p.libre)).toBe(true);
    });

    it("retorna programas mixto cuando no hay versión libre para la plataforma", () => {
        const resultado = sugerirProgramas("arte.ai", "windows");
        expect(resultado.conocido).toBe(true);
        expect(resultado.programas.some((p) => !p.libre)).toBe(true);
    });
});