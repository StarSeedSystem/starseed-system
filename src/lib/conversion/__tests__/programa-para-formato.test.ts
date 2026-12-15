import { describe, it, expect } from "vitest";
import {
    extensionDe,
    sugerirProgramas,
    TABLA_FORMATOS,
    esFormatoConvertible,
} from "../programa-para-formato";

describe("extensionDe", () => {
    it("devuelve la extensión en minúsculas", () => {
        expect(extensionDe("foto.PSD")).toBe("psd");
        expect(extensionDe("documento.pdf")).toBe("pdf");
        expect(extensionDe("ARCHIVO.TXT")).toBe("txt");
    });

    it("maneja extensiones compuestas como .tar.gz", () => {
        expect(extensionDe("archivo.tar.gz")).toBe("gz");
        expect(extensionDe("backup.tar.bz2")).toBe("bz2");
    });

    it("devuelve vacío si no hay extensión", () => {
        expect(extensionDe("README")).toBe("");
        expect(extensionDe(".gitignore")).toBe("");
        expect(extensionDe("")).toBe("");
    });

    it("ignora rutas y toma solo el nombre del archivo", () => {
        expect(extensionDe("/home/user/foto.psd")).toBe("psd");
        expect(extensionDe("carpeta/sub/documento.docx")).toBe("docx");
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
            expect(TABLA_FORMATOS[ext]).toBeDefined();
            expect(TABLA_FORMATOS[ext].descripcion).toBeTruthy();
            expect(Array.isArray(TABLA_FORMATOS[ext].programas)).toBe(true);
            expect(TABLA_FORMATOS[ext].programas.length).toBeGreaterThan(0);
        }
    });

    it("cada programa tiene nombre, plataformas y libre", () => {
        for (const [, data] of Object.entries(TABLA_FORMATOS)) {
            for (const prog of data.programas) {
                expect(prog.nombre).toBeTruthy();
                expect(Array.isArray(prog.plataformas)).toBe(true);
                expect(prog.plataformas.length).toBeGreaterThan(0);
                expect(typeof prog.libre).toBe("boolean");
                for (const p of prog.plataformas) {
                    expect(["windows", "macos", "linux", "android", "ios", "web"]).toContain(p);
                }
            }
        }
    });
});

describe("sugerirProgramas", () => {
    it("devuelve conocido true y programas para extensión conocida", () => {
        const r = sugerirProgramas("foto.PSD", "macos");
        expect(r.conocido).toBe(true);
        expect(r.extension).toBe("psd");
        expect(r.descripcion).toBeTruthy();
        expect(r.programas.length).toBeGreaterThanOrEqual(2);
        expect(r.puedeConvertirseEnFilee).toBeDefined();
    });

    it("filtra por plataforma ios", () => {
        const r = sugerirProgramas("foto.psd", "ios");
        for (const prog of r.programas) {
            expect(prog.plataformas).toContain("ios");
        }
    });

    it("pone programas libres primero", () => {
        const r = sugerirProgramas("foto.psd", "macos");
        const libres = r.programas.filter((p) => p.libre);
        const noLibres = r.programas.filter((p) => !p.libre);
        // Los libres deben aparecer antes que los no libres
        if (libres.length > 0 && noLibres.length > 0) {
            const primerLibre = r.programas.indexOf(libres[0]);
            const primerNoLibre = r.programas.indexOf(noLibres[0]);
            expect(primerLibre).toBeLessThan(primerNoLibre);
        }
    });

    it("devuelve conocido false para extensión desconocida", () => {
        const r = sugerirProgramas("archivo.xyz123", "macos");
        expect(r.conocido).toBe(false);
        expect(r.programas).toEqual([]);
        expect(r.descripcion).toBe("Formato sin programa conocido; puedes guardarlo tal cual.");
        expect(r.extension).toBe("xyz123");
    });

    it("maneja .tar.gz correctamente", () => {
        const r = sugerirProgramas("backup.tar.gz", "linux");
        expect(r.extension).toBe("gz");
    });
});

describe("esFormatoConvertible", () => {
    it("devuelve true para formatos que Filee convierte", () => {
        expect(esFormatoConvertible("pdf")).toBe(true);
        expect(esFormatoConvertible("jpg")).toBe(true);
        expect(esFormatoConvertible("png")).toBe(true);
        expect(esFormatoConvertible("md")).toBe(true);
        expect(esFormatoConvertible("docx")).toBe(true);
    });

    it("devuelve false para formatos que Filee no convierte", () => {
        expect(esFormatoConvertible("psd")).toBe(false);
        expect(esFormatoConvertible("blend")).toBe(false);
        expect(esFormatoConvertible("xyz123")).toBe(false);
    });
});