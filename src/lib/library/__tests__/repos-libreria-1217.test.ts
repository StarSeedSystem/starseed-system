// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import * as path from "node:path";
import { describe, expect, it } from "vitest";

import { allPackages, VALID_KINDS, type LibraryPackage } from "../packages";
import {
    cargarTanda1217,
    CONTRATO_1217,
    CONTRATOS_1217,
    DECISIONES_1217,
    FICHAS_REPOS_1217,
    IDS_SIEMBRA_1217,
    LICENCIAS_VERIFICADAS_1217,
    contratoDe1217,
    type FichaTanda1217,
} from "../repos-1217";

const RAIZ = path.resolve(__dirname, "../../../..");

// Catálogo actual de la Biblioteca (sin la tanda 1217).
const PACKAGES: LibraryPackage[] = allPackages();

describe("tanda 1217 · RSCode, Archify y Freefall (3 fichas, importación estática)", () => {
    it("son 3 fichas con ids únicos, sin chocar con los de packages.ts", () => {
        expect(FICHAS_REPOS_1217).toHaveLength(3);
        const ids = FICHAS_REPOS_1217.map((p) => p.id);
        expect(new Set(ids).size).toBe(ids.length);
        for (const id of ids) {
            expect(PACKAGES.filter((p) => p.id === id), id).toHaveLength(0);
        }
    });

    it("toda ficha trae licencia, versión sin espacios y URL canónica de GitHub", () => {
        const crudas = cargarTanda1217();
        for (const p of FICHAS_REPOS_1217) {
            const f = crudas.find((x: FichaTanda1217) => x.id === p.id)!;
            expect(VALID_KINDS, p.id).toContain(p.kind);
            expect(String(p.payload.upstream), p.id).toBe(`https://github.com/${f.repo}`);
            expect(p.payload.externalUrl, p.id).toBe(p.payload.upstream);
            expect(String(p.payload.licencia).length, p.id).toBeGreaterThan(2);
            expect(p.payload.licencia, p.id).toBe(f.licencia);
            expect(p.version, p.id).not.toMatch(/\s/);
            expect(p.version.length, p.id).toBeGreaterThan(0);
            expect(p.payload.versionPublicada, p.id).toBe(f.version_actual);
            expect(p.payload.canal, p.id).toBe(f.canal);
            expect(p.payload.estado, p.id).toBe(f.estado);
            expect(p.payload.efecto, p.id).toBe(f.efecto);
            expect(p.payload.preinstalar, p.id).toBe(f.preinstalar);
            expect(p.payload.claude, p.id).toBe(f.claude);
            expect(p.payload.grupo, p.id).toBe(f.grupo);
            expect(p.payload.fechaVersion, p.id).toBe(f.fecha_version);
            expect(p.payload.actividad, p.id).toBe(f.actividad);
            expect(p.payload.gratis, p.id).toBe(f.gratis);
            expect(p.payload.gratisMotivo, p.id).toBe(f.gratis_motivo);
            expect(p.payload.corre_aqui, p.id).toBe(f.corre_aqui);
            expect(String(p.payload.aviso).length, p.id).toBeGreaterThan(10);
            expect(p.description.length, p.id).toBeGreaterThan(40);
            expect(p.payload.contrato, p.id).toBe(CONTRATO_1217);
            expect(p.payload.route, p.id).toBeUndefined();
            expect(p.payload.skillId, p.id).toBeUndefined();
            expect(p.comingSoon, p.id).toBeFalsy();
            expect(p.tags, p.id).toContain("ola-1217");
            expect(p.sourceRepoId, p.id).toBe("starseed-labs");
            expect(p.author, p.id).toBe(f.repo.split("/")[0]);
        }
    });

    it("el kind «tool» de la ficha se pinta como «app»", () => {
        expect(FICHAS_REPOS_1217[0].kind).toBe("app");
        expect(FICHAS_REPOS_1217[1].kind).toBe("app");
        expect(FICHAS_REPOS_1217[2].kind).toBe("app");
        expect(FICHAS_REPOS_1217[0].payload.licencia).toBe("Apache-2.0");
        expect(FICHAS_REPOS_1217[1].payload.licencia).toBe("Apache-2.0");
        expect(FICHAS_REPOS_1217[2].payload.licencia).toBe("MIT");
    });

    it("las secciones del JSON cuadran: 2 decisiones y 2 licencias verificadas", () => {
        expect(DECISIONES_1217).toHaveLength(2);
        for (const texto of DECISIONES_1217) expect(texto.length).toBeGreaterThan(40);
        expect(Object.keys(LICENCIAS_VERIFICADAS_1217)).toHaveLength(2);
        expect(LICENCIAS_VERIFICADAS_1217["rokartur/rscode"]).toMatch(/Apache-2\.0/);
        expect(LICENCIAS_VERIFICADAS_1217["tt-a1i/archify"]).toMatch(/Apache-2\.0/);
    });

    it("los dos grupos (infra, agentes) apuntan al contrato de la tanda", () => {
        expect(CONTRATO_1217).toBe("architecture/repos-libreria-1217.md");
        expect(Object.keys(CONTRATOS_1217).sort()).toEqual(["agentes", "infra"]);
        for (const c of Object.values(CONTRATOS_1217)) expect(c).toBe(CONTRATO_1217);
        const crudas = cargarTanda1217();
        const grupos = new Set(crudas.map((f: FichaTanda1217) => f.grupo));
        for (const g of grupos) expect(CONTRATOS_1217[g], g).toBe(CONTRATO_1217);
        for (const f of crudas) {
            expect(contratoDe1217(f as FichaTanda1217)).toBe(CONTRATO_1217);
        }
    });
});

describe("tanda 1217 · siembra y carga estática", () => {
    it("IDS_SIEMBRA_1217 coincide con el JSON (preinstalar «siempre», 3) y no se repite", () => {
        const crudas = cargarTanda1217();
        const delJson = crudas
            .filter((f: FichaTanda1217) => f.preinstalar === "siempre")
            .map((f: FichaTanda1217) => f.id);
        expect(delJson).toHaveLength(3);
        expect([...IDS_SIEMBRA_1217]).toEqual(delJson);
        expect(new Set(IDS_SIEMBRA_1217).size).toBe(IDS_SIEMBRA_1217.length);
    });

    it("repos-1217.ts usa import estático del JSON (peso ligero) y no usa node:fs ni 'use client'", () => {
        const fuente = readFileSync(path.join(RAIZ, "src/lib/library/repos-1217.ts"), "utf8");
        expect(fuente).toMatch(/import datos from ["']\.\.\/\.\.\/\.\.\/config\/repos-libreria-1217\.json["']/);
        expect(fuente).not.toMatch(/^\s*import[^;]*from\s+["']node:/m);
        expect(fuente).not.toMatch(/^\s*["']use client["']/m);
        expect(fuente).not.toMatch(/\breadFileSync\b|\bfs\./);
    });
});

describe("tanda 1217 · cableado en la Librería, las actualizaciones y la siembra", () => {
    it("las fichas 1217 tienen payload correcto para RSCode y Archify", () => {
        const rscode = FICHAS_REPOS_1217.find((p) => p.id === "lib-rokartur-rscode")!;
        const archify = FICHAS_REPOS_1217.find((p) => p.id === "lib-tt-a1i-archify")!;
        expect(rscode.name).toBe("RSCode · Editor de código open source (Apache-2.0, escritorio macOS/Linux/Windows)");
        expect(archify.name).toBe("Archify · Habilidad de agentes para generar diagramas de arquitectura (Apache-2.0)");
        expect(rscode.payload.grupo).toBe("infra");
        expect(archify.payload.grupo).toBe("agentes");
        expect(rscode.payload.claude).toBe("no");
        expect(archify.payload.claude).toBe("skill");
        expect(rscode.payload.corre_aqui).toBe(false);
        expect(archify.payload.corre_aqui).toBe(true);
    });
});