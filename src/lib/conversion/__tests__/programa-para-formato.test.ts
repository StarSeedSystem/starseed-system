import { describe, expect, it } from "vitest";

import {
    ProgramaSugerido,
    TABLA_FORMATOS,
    extensionDe,
    sugerirProgramas,
    esFormatoConvertible,
} from "../programa-para-formato";

describe("extensionDe", () => {
    it("extrae la extensión simple en minúsculas", () => {
        expect(extensionDe("foto.PSD")).toBe("psd");
        expect(extensionDe("documento.pdf")).toBe("pdf");
        expect(extensionDe("archivo.TXT")).toBe("txt");
    });

    it("maneja nombres sin extensión", () => {
        expect(extensionDe("README")).toBe("");
        expect(extensionDe("archivo")).toBe("");
        expect(extensionDe("")).toBe("");
    });

    it("maneja extensiones compuestas como .tar.gz", () => {
        expect(extensionDe("backup.tar.gz")).toBe("gz");
        expect(extensionDe("archive.TAR.GZ")).toBe("gz");
    });

    it("ignora rutas y query strings", () => {
        expect(extensionDe("/ruta/archivo.docx")).toBe("docx");
        expect(extensionDe("https://ejemplo.com/archivo.pdf?token=123")).toBe("pdf");
    });
});

describe("TABLA_FORMATOS", () => {
    it("tiene al menos 25 extensiones", () => {
        expect(Object.keys(TABLA_FORMATOS).length).toBeGreaterThanOrEqual(25);
    });

    it("contiene las extensiones requeridas", () => {
        const requeridas = [
            "blend", "kra", "psd", "xcf", "svg", "ai", "dwg", "dxf",
            "stl", "3mf", "step", "gltf", "glb", "obj", "fbx",
            "mkv", "flac", "opus", "ogg", "epub", "mobi",
            "odt", "ods", "odp", "7z", "rar", "iso", "torrent",
            "sqlite", "parquet", "ipynb", "md"
        ];
        for (const ext of requeridas) {
            expect(ext in TABLA_FORMATOS).toBe(true);
        }
    });

    it("cada entrada tiene descripción y al menos un programa", () => {
        for (const [ext, info] of Object.entries(TABLA_FORMATOS)) {
            expect(info.descripcion).toBeTruthy();
            expect(info.programas.length).toBeGreaterThan(0);
            for (const prog of info.programas) {
                expect(prog.nombre).toBeTruthy();
                expect(prog.plataformas.length).toBeGreaterThan(0);
                expect(typeof prog.libre).toBe("boolean");
            }
        }
    });
});

describe("sugerirProgramas", () => {
    it("devuelve conocido true y programas para extensión conocida", () => {
        const resultado = sugerirProgramas("foto.PSD", "linux");
        expect(resultado.conocido).toBe(true);
        expect(resultado.extension).toBe("psd");
        expect(resultado.programas.length).toBeGreaterThanOrEqual(2);
        expect(resultado.descripcion).toBeTruthy();
    });

    it("filtra por plataforma (ios excluye programas de escritorio)", () => {
        const linux = sugerirProgramas("modelo.blend", "linux");
        const ios = sugerirProgramas("modelo.blend", "ios");

        expect(linux.programas.length).toBeGreaterThanOrEqual(ios.programas.length);
        for (const prog of ios.programas) {
            expect(prog.plataformas).toContain("ios");
        }
    });

    it("ordena programas libres primero", () => {
        const resultado = sugerirProgramas("documento.odt", "linux");
        const libres = resultado.programas.filter((p) => p.libre);
        const noLibres = resultado.programas.filter((p) => !p.libre);
        expect(libres.length).toBeGreaterThan(0);
        if (noLibres.length > 0) {
            const idxLibre = resultado.programas.indexOf(libres[libres.length - 1]);
            const idxNoLibre = resultado.programas.indexOf(noLibres[0]);
            expect(idxLibre).toBeLessThan(idxNoLibre);
        }
    });

    it("devuelve conocido false para extensión desconocida", () => {
        const resultado = sugerirProgramas("archivo.xyzdesconocido", "linux");
        expect(resultado.conocido).toBe(false);
        expect(resultado.programas).toEqual([]);
        expect(resultado.descripcion).toBe("Formato sin programa conocido; puedes guardarlo tal cual.");
        expect(resultado.extension).toBe("xyzdesconocido");
    });

    it("incluye puedeConvertirseEnFilee basado en formatos.ts", () => {
        const psd = sugerirProgramas("foto.psd", "linux");
        const xyz = sugerirProgramas("archivo.xyz", "linux");
        expect(typeof psd.puedeConvertirseEnFilee).toBe("boolean");
        expect(typeof xyz.puedeConvertirseEnFilee).toBe("boolean");
    });
});

describe("esFormatoConvertible", () => {
    it("devuelve true para formatos que Filee convierte", () => {
        expect(esFormatoConvertible("png")).toBe(true);
        expect(esFormatoConvertible("jpg")).toBe(true);
        expect(esFormatoConvertible("pdf")).toBe(true);
        expect(esFormatoConvertible("md")).toBe(true);
    });

    it("devuelve false para formatos que Filee no convierte", () => {
        expect(esFormatoConvertible("psd")).toBe(false);
        expect(esFormatoConvertible("blend")).toBe(false);
        expect(esFormatoConvertible("kra")).toBe(false);
        expect(esFormatoConvertible("xyz")).toBe(false);
    });
});
