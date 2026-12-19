// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import * as path from "node:path";
import { describe, expect, it } from "vitest";

import { allPackages, VALID_KINDS, type LibraryPackage } from "../packages";
import {
    cargarTanda1217B,
    CONTRATO_1217B,
    CONTRATOS_1217B,
    DECISIONES_1217B,
    FICHAS_REPOS_1217B,
    IDS_SIEMBRA_1217B,
    LICENCIAS_VERIFICADAS_1217B,
    contratoDe1217B,
    type FichaTanda1217B,
} from "../repos-1217b";

const RAIZ = path.resolve(__dirname, "../../../..");

const PACKAGES: LibraryPackage[] = allPackages();

describe("tanda 1217B · freefall (1 ficha, importación estática)", () => {
    it("es 1 ficha con id único, sin chocar con los de packages.ts", () => {
        expect(FICHAS_REPOS_1217B).toHaveLength(1);
        const ids = FICHAS_REPOS_1217B.map((p) => p.id);
        expect(new Set(ids).size).toBe(ids.length);
        for (const id of ids) {
            expect(PACKAGES.filter((p) => p.id === id), id).toHaveLength(0);
        }
    });

    it("toda ficha trae licencia, versión sin espacios y URL canónica de GitHub", () => {
        const crudas = cargarTanda1217B();
        for (const p of FICHAS_REPOS_1217B) {
            const f = crudas.find((x: FichaTanda1217B) => x.id === p.id)!;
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
            expect(p.payload.contrato, p.id).toBe(CONTRATO_1217B);
            expect(p.payload.route, p.id).toBeUndefined();
            expect(p.payload.skillId, p.id).toBeUndefined();
            expect(p.comingSoon, p.id).toBeFalsy();
            expect(p.tags, p.id).toContain("ola-1217b");
            expect(p.sourceRepoId, p.id).toBe("starseed-labs");
            expect(p.author, p.id).toBe(f.repo.split("/")[0]);
        }
    });

    it("el kind «tool» de la ficha se pinta como «app»", () => {
        expect(FICHAS_REPOS_1217B[0].kind).toBe("app");
        expect(FICHAS_REPOS_1217B[0].payload.licencia).toBe("MIT");
    });

    it("las secciones del JSON cuadran: 1 decisión y 1 licencia verificadas", () => {
        expect(DECISIONES_1217B).toHaveLength(1);
        for (const texto of DECISIONES_1217B) expect(texto.length).toBeGreaterThan(40);
        expect(Object.keys(LICENCIAS_VERIFICADAS_1217B)).toHaveLength(1);
        expect(LICENCIAS_VERIFICADAS_1217B["walidboulanouar/freefall"]).toMatch(/MIT/);
    });

    it("el grupo de la ficha apunta al contrato de la tanda", () => {
        expect(CONTRATO_1217B).toBe("architecture/repos-libreria-1217b.md");
        expect(Object.keys(CONTRATOS_1217B).sort()).toEqual(["agentes"]);
        for (const c of Object.values(CONTRATOS_1217B)) expect(c).toBe(CONTRATO_1217B);
        const crudas = cargarTanda1217B();
        const grupos = new Set(crudas.map((f: FichaTanda1217B) => f.grupo));
        for (const g of grupos) expect(CONTRATOS_1217B[g], g).toBe(CONTRATO_1217B);
        for (const f of crudas) {
            expect(contratoDe1217B(f as FichaTanda1217B)).toBe(CONTRATO_1217B);
        }
    });
});

describe("tanda 1217B · siembra y carga estática", () => {
    it("IDS_SIEMBRA_1217B coincide con el JSON (preinstalar «siempre», 1) y no se repite", () => {
        const crudas = cargarTanda1217B();
        const delJson = crudas
            .filter((f: FichaTanda1217B) => f.preinstalar === "siempre")
            .map((f: FichaTanda1217B) => f.id);
        expect(delJson).toHaveLength(1);
        expect([...IDS_SIEMBRA_1217B]).toEqual(delJson);
        expect(new Set(IDS_SIEMBRA_1217B).size).toBe(IDS_SIEMBRA_1217B.length);
    });

    it("repos-1217b.ts usa import estático del JSON (peso ligero) y no usa node:fs ni 'use client'", () => {
        const fuente = readFileSync(path.join(RAIZ, "src/lib/library/repos-1217b.ts"), "utf8");
        expect(fuente).toMatch(/import datos from ["']\.\.\/\.\.\/\.\.\/config\/repos-libreria-1217b\.json["']/);
        expect(fuente).not.toMatch(/^\s*import[^;]*from\s+["']node:/m);
        expect(fuente).not.toMatch(/^\s*["']use client["']/m);
        expect(fuente).not.toMatch(/\breadFileSync\b|\bfs\./);
    });
});

describe("tanda 1217B · cableado en la Librería, las actualizaciones y la siembra", () => {
    it("las fichas 1217B tienen payload correcto para freefall", () => {
        const freefall = FICHAS_REPOS_1217B.find((p) => p.id === "lib-walidboulanouar-freefall")!;
        expect(freefall.name).toContain("freefall");
        expect(freefall.payload.grupo).toBe("agentes");
        expect(freefall.payload.claude).toBe("no");
        expect(freefall.payload.corre_aqui).toBe(false);
        expect(freefall.payload.efecto).toBe("HERRAMIENTA-AGENTE");
    });

    it("la siembra ofrece la 1 ficha «siempre» (sin repetir ids)", async () => {
        const { RECOMMENDED_PACKAGE_IDS, SEED_VERSION } = await import("../defaults-seed");
        expect(SEED_VERSION).toBe(29);
        for (const id of IDS_SIEMBRA_1217B) {
            expect(RECOMMENDED_PACKAGE_IDS, id).toContain(id);
        }
        expect(new Set(RECOMMENDED_PACKAGE_IDS).size).toBe(RECOMMENDED_PACKAGE_IDS.length);
        const siembra = readFileSync(path.join(RAIZ, "src/lib/library/defaults-seed.ts"), "utf8");
        expect(siembra).toMatch(/IDS_SIEMBRA_1217B/);
        expect(siembra).toMatch(/import.*repos-1217b/);
    });

    it("ninguna ficha 1217B entra estática en packages.ts (el JSON no cuelga del layout raíz)", () => {
        const paquetes = readFileSync(path.join(RAIZ, "src/lib/library/packages.ts"), "utf8");
        expect(paquetes).not.toMatch(/repos-1217b/);
        expect(paquetes).not.toMatch(/repos-libreria-1217b/);
    });
});
