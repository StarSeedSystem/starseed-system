import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import * as path from "node:path";

import { allPackages, VALID_KINDS, type LibraryPackage } from "../packages";
import {
    cargarFichas1217,
    cargarDecisiones1217,
    cargarLicenciasVerificadas1217,
    type FichaTanda1217,
} from "../repos-1217";
import { IDS_SIEMBRA_1217, CONTRATO_1217 } from "../repos-1217-ids";

const RAIZ = path.resolve(__dirname, "..");
const PACKAGES = allPackages();

async function cargarTodo() {
    const [fichas, decisiones, licencias] = await Promise.all([
        cargarFichas1217(),
        cargarDecisiones1217(),
        cargarLicenciasVerificadas1217(),
    ]);
    return { fichas, decisiones, licencias };
}

const porId = (fichas: LibraryPackage[], id: string) => fichas.find((p) => p.id === id)!;

describe("tanda 1217 · Freefall, RSCode y Archify (3 fichas)", () => {
    it("son 3 fichas con ids únicos, sin chocar con los de packages.ts", async () => {
        const { fichas } = await cargarTodo();
        expect(fichas).toHaveLength(3);
        const ids = fichas.map((p) => p.id);
        expect(new Set(ids).size).toBe(ids.length);
        for (const id of ids) {
            expect(PACKAGES.filter((p) => p.id === id), id).toHaveLength(0);
        }
    });

    it("todos los ids de siembra coinciden con las fichas y no se repiten", async () => {
        const { fichas } = await cargarTodo();
        const idsDeFichas = fichas.map((p) => p.id);
        expect(new Set(IDS_SIEMBRA_1217)).toEqual(new Set(idsDeFichas));
        expect(new Set(IDS_SIEMBRA_1217).size).toBe(IDS_SIEMBRA_1217.length);
    });

    it("las fichas traen licencia, versión sin espacios y URL canónica de GitHub", async () => {
        const { fichas, decisiones, licencias } = await cargarTodo();
        expect(decisiones).toHaveLength(3);
        for (const texto of decisiones) expect(texto.length).toBeGreaterThan(40);
        expect(Object.keys(licencias)).toHaveLength(3);

        for (const p of fichas) {
            expect(VALID_KINDS, p.id).toContain(p.kind);
            expect(String(p.payload.upstream), p.id).toMatch(/^https:\/\/github\.com\/[^/]+\/[^/]+$/);
            expect(p.payload.licencia, p.id).toBeTruthy();
            expect(p.payload.licencia).toMatch(/MIT|Apache-2\.0/);
            expect(p.version, p.id).not.toMatch(/\s/);
            expect(p.payload.versionPublicada, p.id).toBeTruthy();
            expect(p.payload.canal, p.id).toBe("commits");
            expect(p.payload.estado, p.id).toBe("activo");
            expect(p.payload.efecto, p.id).toBeTruthy();
            expect(p.payload.preinstalar, p.id).toBe("siempre");
            expect(p.payload.claude, p.id).toBeTruthy();
            expect(p.payload.grupo, p.id).toBeTruthy();
            expect(p.tags, p.id).toContain("ola-1217");
            expect(p.sourceRepoId, p.id).toBe("starseed-labs");
            expect(p.author, p.id).toBeTruthy();
            expect(p.payload.contrato, p.id).toBe(CONTRATO_1217);
            expect(p.comingSoon, p.id).toBeFalsy();
        }
    });

    it("los repos con claude='skill' tienen skillId definido", async () => {
        const { fichas } = await cargarTodo();
        for (const p of fichas) {
            if (p.payload.claude === "skill") {
                expect(p.payload.skillId, p.id).toBeDefined();
            }
        }
    });

    it("freefall es el motor de control directo de Astraura", async () => {
        const { fichas } = await cargarTodo();
        const freefall = porId(fichas, "lib-walidboulanouar-freefall");
        expect(freefall.name).toContain("Freefall");
        expect(freefall.payload.grupo).toBe("agentes");
        expect(freefall.payload.efecto).toBe("HERRAMIENTA-AGENTE");
        expect(freefall.free).toBe(true);
    });

    it("el contrato apunta al archivo correcto", () => {
        expect(CONTRATO_1217).toBe("architecture/repos-libreria-1217.md");
    });
});

describe("tanda 1217 · siembra y carga perezosa", () => {
    it("repos-1217-ids.ts tampoco importa el JSON: es el módulo pequeño de la siembra", () => {
        const fuente = readFileSync(path.join(RAIZ, "repos-1217-ids.ts"), "utf8");
        expect(fuente).not.toMatch(/repos-libreria-1217\.json["']/);
        expect(fuente).toMatch(/IDS_SIEMBRA_1217/);
    });

    it("repos-1217.ts carga perezosa el JSON con import() dinámico", () => {
        const fuente = readFileSync(path.join(RAIZ, "repos-1217.ts"), "utf8");
        expect(fuente).toMatch(/await import\(["']\.\.\/\.\.\/\.\.\/config\/repos-libreria-1217\.json["']\)/);
        expect(fuente).not.toMatch(/^\s*import.*from\s+["'][^"']*repos-libreria-1217\.json["']/m);
        expect(fuente).not.toMatch(/^\s*import[^;]*from\s+["']node:/m);
        expect(fuente).not.toMatch(/^\s*["']use client["']/m);
    });
});