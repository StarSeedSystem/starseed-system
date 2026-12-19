// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import * as path from "node:path";
import { describe, expect, it } from "vitest";

import { allPackages, VALID_KINDS, type LibraryPackage } from "../packages";
import {
    cargarDecisiones1217B,
    cargarFichas1217B,
    cargarLicenciasVerificadas1217B,
    cargarTanda1217B,
    CONTRATO_1217B as CONTRATO_1217B_REPOS,
    CONTRATOS_1217B,
    contratoDe1217B,
    type FichaTanda1217B,
} from "../repos-1217b";
import { CONTRATO_1217B, IDS_SIEMBRA_1217B } from "../repos-1217b-ids";

const RAIZ = path.resolve(__dirname, "../../../..");

// Catálogo actual de la Biblioteca (sin la tanda 1217B).
const PACKAGES: LibraryPackage[] = allPackages();

async function cargarTodo() {
    const [fichas, crudas, decisiones, licencias] = await Promise.all([
        cargarFichas1217B(),
        cargarTanda1217B(),
        cargarDecisiones1217B(),
        cargarLicenciasVerificadas1217B(),
    ]);
    return { fichas, crudas, decisiones, licencias };
}

const porId = (fichas: LibraryPackage[], id: string) => fichas.find((p) => p.id === id)!;

describe("tanda 1217B · la ficha de Freefall (carga perezosa)", () => {
    it("es 1 ficha con id único, sin chocar con los de packages.ts", async () => {
        const { fichas, crudas } = await cargarTodo();
        expect(crudas).toHaveLength(1);
        expect(fichas).toHaveLength(1);
        const ids = fichas.map((p) => p.id);
        expect(new Set(ids).size).toBe(ids.length);
        for (const id of ids) {
            expect(PACKAGES.filter((p) => p.id === id), id).toHaveLength(0);
        }
    });

    it("la ficha trae licencia MIT, versión sin espacios y URL canónica de GitHub", async () => {
        const { fichas, crudas } = await cargarTodo();
        for (const p of fichas) {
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

    it("el kind «tool» se pinta como «app»", async () => {
        const { fichas } = await cargarTodo();
        expect(porId(fichas, "lib-walidboulanouar-freefall").kind).toBe("app");
        expect(porId(fichas, "lib-walidboulanouar-freefall").payload.canal).toBe("releases");
        expect(porId(fichas, "lib-walidboulanouar-freefall").version).toBe("0.1.0");
        expect(porId(fichas, "lib-walidboulanouar-freefall").payload.licencia).toBe("MIT");
    });

    it("las secciones del JSON cuadran: decisiones y licencias_verificadas", async () => {
        const { decisiones, licencias } = await cargarTodo();
        expect(decisiones).toHaveLength(1);
        for (const texto of decisiones) expect(texto.length).toBeGreaterThan(40);
        expect(Object.keys(licencias)).toContain("walidboulanouar/freefall");
        for (const texto of Object.values(licencias)) {
            expect(String(texto)).toMatch(/2026-12-17/);
        }
    });

    it("el grupo apunta al contrato de la tanda", async () => {
        const { crudas } = await cargarTodo();
        expect(CONTRATO_1217B).toBe("architecture/control-directo-freefall-1217.md");
        expect(CONTRATO_1217B_REPOS).toBe(CONTRATO_1217B);
        expect(Object.keys(CONTRATOS_1217B).sort()).toEqual(["agentes"]);
        for (const c of Object.values(CONTRATOS_1217B)) expect(c).toBe(CONTRATO_1217B);
        const grupos = new Set(crudas.map((f: FichaTanda1217B) => f.grupo));
        for (const g of grupos) expect(CONTRATOS_1217B[g], g).toBe(CONTRATO_1217B);
        for (const f of crudas) {
            expect(contratoDe1217B(f as FichaTanda1217B)).toBe(CONTRATO_1217B);
        }
    });
});

describe("tanda 1217B · siembra y carga perezosa", () => {
    it("IDS_SIEMBRA_1217B coincide con el JSON (preinstalar «siempre», 1) y no se repite", async () => {
        const { crudas } = await cargarTodo();
        const delJson = crudas
            .filter((f: FichaTanda1217B) => f.preinstalar === "siempre")
            .map((f: FichaTanda1217B) => f.id);
        expect(delJson).toHaveLength(1);
        expect([...IDS_SIEMBRA_1217B]).toEqual(delJson);
        expect(new Set(IDS_SIEMBRA_1217B).size).toBe(IDS_SIEMBRA_1217B.length);
    });

    it("repos-1217b.ts no tiene import estático del JSON: entra con import() dinámico y cargarFichas1217B es async", async () => {
        const fuente = readFileSync(path.join(RAIZ, "src/lib/library/repos-1217b.ts"), "utf8");
        expect(fuente).not.toMatch(/^\s*import[^;]*from\s+["'][^"']*repos-libreria-1217b\.json["']/m);
        expect(fuente).toMatch(/await import\(["'][^"']*repos-libreria-1217b\.json["']\)/);
        expect(fuente).not.toMatch(/^\s*import[^;]*from\s+["']node:/m);
        expect(fuente).not.toMatch(/^\s*["']use client["']/m);
        expect(fuente).not.toMatch(/\breadFileSync\b|\bfs\./);
        expect(cargarFichas1217B.constructor.name).toBe("AsyncFunction");
        const promesa = cargarFichas1217B();
        expect(promesa).toBeInstanceOf(Promise);
        const fichas = await promesa;
        expect(fichas).toHaveLength(1);
    });

    it("repos-1217b-ids.ts tampoco importa el JSON: es el módulo pequeño de la siembra", () => {
        const fuente = readFileSync(path.join(RAIZ, "src/lib/library/repos-1217b-ids.ts"), "utf8");
        expect(fuente).not.toMatch(/repos-libreria-1217b\.json["']/);
        expect(fuente).toMatch(/IDS_SIEMBRA_1217B/);
    });
});

describe("tanda 1217B · cableado en la Librería y la siembra", () => {
    it("la tienda carga las fichas 1217B con import() dinámico (sin import estático del JSON)", () => {
        const tienda = readFileSync(path.join(RAIZ, "src/components/library/package-store.tsx"), "utf8");
        expect(tienda).not.toMatch(/^\s*import[^;]*from\s+["'][^"']*repos-libreria-1217b\.json["']/m);
        expect(tienda).toMatch(/import\(["']@\/lib\/library\/repos-1217b["']\)/);
        expect(tienda).toMatch(/cargarFichas1217BPerezosas/);
    });

    it("la ruta de actualizaciones pide las fichas 1217B y las sigue por releases contra GitHub", () => {
        const ruta = readFileSync(path.join(RAIZ, "src/app/api/library/actualizaciones/route.ts"), "utf8");
        expect(ruta).toMatch(/import \{ cargarFichas1217B \} from "@\/lib\/library\/repos-1217b"/);
        expect(ruta).toMatch(/await cargarFichas1217B\(\)/);
        expect(ruta).toMatch(/\.\.\.fichas1217b/);
    });

    it("la siembra ofrece la ficha «siempre» sin repetir ids", async () => {
        const { RECOMMENDED_PACKAGE_IDS } = await import("../defaults-seed");
        for (const id of IDS_SIEMBRA_1217B) {
            expect(RECOMMENDED_PACKAGE_IDS, id).toContain(id);
        }
        expect(new Set(RECOMMENDED_PACKAGE_IDS).size).toBe(RECOMMENDED_PACKAGE_IDS.length);
    });

    it("ninguna ficha 1217B entra estática en packages.ts (el JSON no cuelga del layout raíz)", () => {
        const paquetes = readFileSync(path.join(RAIZ, "src/lib/library/packages.ts"), "utf8");
        expect(paquetes).not.toMatch(/repos-1217b/);
        expect(paquetes).not.toMatch(/repos-libreria-1217b/);
    });
});