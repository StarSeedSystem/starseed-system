// @vitest-environment jsdom
import { IDS_SIEMBRA_APROBADAS } from "../repos-aprobadas";
import { readFileSync } from "node:fs";
import * as path from "node:path";
import { describe, expect, it } from "vitest";

import { allPackages, VALID_KINDS, type LibraryPackage } from "../packages";
import {
    cargarDecisiones1213,
    cargarDuplicadas1213,
    cargarExcluidas1213,
    cargarFichas1213,
    cargarLicenciasVerificadas1213,
    cargarRevisar1213,
    cargarSinRepo1213,
    cargarTanda1213,
    contratoDe1213,
    CONTRATO_1213 as CONTRATO_1213_REPOS,
    CONTRATOS_1213,
    type FichaTanda1213,
} from "../repos-1213";
import { CONTRATO_1213, IDS_SIEMBRA_1213 } from "../repos-1213-ids";

const RAIZ = path.resolve(__dirname, "../../../..");

// Catálogo actual de la Biblioteca (sin la tanda 1213, que cablea LIB1213B:
// cuando se cablee, el conteo por ficha pasará a 1, como en repos-1104.test.ts).
const PACKAGES: LibraryPackage[] = allPackages();

async function cargarTodo() {
    const [fichas, crudas, decisiones, excluidas, revisar, sinRepo, duplicadas, licencias] =
        await Promise.all([
            cargarFichas1213(),
            cargarTanda1213(),
            cargarDecisiones1213(),
            cargarExcluidas1213(),
            cargarRevisar1213(),
            cargarSinRepo1213(),
            cargarDuplicadas1213(),
            cargarLicenciasVerificadas1213(),
        ]);
    return { fichas, crudas, decisiones, excluidas, revisar, sinRepo, duplicadas, licencias };
}

const porId = (fichas: LibraryPackage[], id: string) => fichas.find((p) => p.id === id)!;

describe("tanda 1213 · las 354 fichas (carga perezosa)", () => {
    it("son 354 fichas con ids únicos, sin chocar con los de packages.ts", async () => {
        const { fichas, crudas } = await cargarTodo();
        expect(crudas).toHaveLength(354);
        expect(fichas).toHaveLength(354);
        const ids = fichas.map((p) => p.id);
        expect(new Set(ids).size).toBe(ids.length);
        for (const id of ids) {
            expect(PACKAGES.filter((p) => p.id === id), id).toHaveLength(0);
        }
    });
    it("ningún repo de excluidas, revisar o sin_repo está entre las fichas", async () => {
        const { fichas, crudas, excluidas, revisar, sinRepo } = await cargarTodo();
        const repos = new Set(crudas.map((f: FichaTanda1213) => f.repo));
        for (const lista of [excluidas, revisar, sinRepo]) {
            for (const repo of Object.keys(lista)) {
                expect(repos.has(repo), repo).toBe(false);
            }
        }
        // Las fichas convertidas son las mismas 354, en el mismo orden.
        expect(fichas.map((p) => p.id)).toEqual(crudas.map((f: FichaTanda1213) => f.id));
    });

    it("toda ficha trae licencia, versión sin espacios y URL canónica de GitHub", async () => {
        const { fichas, crudas } = await cargarTodo();
        for (const p of fichas) {
            const f = crudas.find((x: FichaTanda1213) => x.id === p.id)!;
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
            expect(p.payload.contrato, p.id).toBe(CONTRATO_1213);
            expect(p.payload.route, p.id).toBeUndefined();
            expect(p.payload.skillId, p.id).toBeUndefined();
            expect(p.comingSoon, p.id).toBeFalsy();
            expect(p.tags, p.id).toContain("ola-1213");
            expect(p.sourceRepoId, p.id).toBe("starseed-labs");
            expect(p.author, p.id).toBe(f.repo.split("/")[0]);
        }
    });

    it("el kind «tool»/«link» de la ficha se pinta como «app» y el «app» se conserva", async () => {
        const { fichas } = await cargarTodo();
        expect(porId(fichas, "lib-11cafe-jaaz").kind).toBe("app");
        expect(porId(fichas, "lib-advplyr-audiobookshelf").kind).toBe("app");
        expect(porId(fichas, "lib-11cafe-jaaz").payload.canal).toBe("commits");
        expect(porId(fichas, "lib-11cafe-jaaz").version).toBe("145dd85");
        expect(porId(fichas, "lib-mattpocock-skills").payload.licencia).toBe("MIT");
    });
    it("las secciones del JSON cuadran: excluidas 24, revisar 14, sin_repo 15, duplicadas 47 y decisiones con su motivo", async () => {
        const { excluidas, revisar, sinRepo, duplicadas, decisiones, licencias } = await cargarTodo();
        expect(Object.keys(excluidas)).toHaveLength(24);
        expect(Object.keys(revisar)).toHaveLength(14);
        expect(Object.keys(sinRepo)).toHaveLength(15);
        expect(Object.keys(duplicadas)).toHaveLength(47);
        expect(decisiones).toHaveLength(5);
        for (const texto of decisiones) expect(texto.length).toBeGreaterThan(40);
        for (const lista of [excluidas, revisar, sinRepo, duplicadas]) {
            for (const motivo of Object.values(lista)) {
                expect(String(motivo).length).toBeGreaterThan(10);
            }
        }
        expect(Object.keys(licencias)).toContain("mattpocock/skills");
        for (const texto of Object.values(licencias)) {
            expect(String(texto)).toMatch(/2026-12-13/);
        }
    });

    it("los siete grupos apuntan al contrato de la tanda", async () => {
        const { crudas } = await cargarTodo();
        expect(CONTRATO_1213).toBe("architecture/repos-libreria-1213.md");
        expect(CONTRATO_1213_REPOS).toBe(CONTRATO_1213);
        expect(Object.keys(CONTRATOS_1213).sort()).toEqual(
            ["agentes", "audiovisual", "conocimiento", "ia-local", "infra", "investigacion", "memorias"],
        );
        for (const c of Object.values(CONTRATOS_1213)) expect(c).toBe(CONTRATO_1213);
        const grupos = new Set(crudas.map((f: FichaTanda1213) => f.grupo));
        for (const g of grupos) expect(CONTRATOS_1213[g], g).toBe(CONTRATO_1213);
        for (const f of crudas.slice(0, 5)) {
            expect(contratoDe1213(f as FichaTanda1213)).toBe(CONTRATO_1213);
        }
    });
});

describe("tanda 1213 · siembra y carga perezosa", () => {
    it("IDS_SIEMBRA_1213 coincide con el JSON (preinstalar «siempre», 63) y no se repite", async () => {
        const { crudas } = await cargarTodo();
        const delJson = crudas
            .filter((f: FichaTanda1213) => f.preinstalar === "siempre")
            .map((f: FichaTanda1213) => f.id);
        expect(delJson).toHaveLength(63);
        expect([...IDS_SIEMBRA_1213]).toEqual(delJson);
        expect(new Set(IDS_SIEMBRA_1213).size).toBe(IDS_SIEMBRA_1213.length);
    });

    it("repos-1213.ts no tiene import estático del JSON: entra con import() dinámico y cargarFichas1213 es async", async () => {
        const fuente = readFileSync(path.join(RAIZ, "src/lib/library/repos-1213.ts"), "utf8");
        expect(fuente).not.toMatch(/^\s*import[^;]*from\s+["'][^"']*repos-libreria-1213\.json["']/m);
        expect(fuente).toMatch(/await import\(["'][^"']*repos-libreria-1213\.json["']\)/);
        expect(fuente).not.toMatch(/^\s*import[^;]*from\s+["']node:/m);
        expect(fuente).not.toMatch(/^\s*["']use client["']/m);
        expect(fuente).not.toMatch(/\breadFileSync\b|\bfs\./);
        expect(cargarFichas1213.constructor.name).toBe("AsyncFunction");
        const promesa = cargarFichas1213();
        expect(promesa).toBeInstanceOf(Promise);
        const fichas = await promesa;
        expect(fichas).toHaveLength(354);
    });

    it("repos-1213-ids.ts tampoco importa el JSON: es el módulo pequeño de la siembra", () => {
        const fuente = readFileSync(path.join(RAIZ, "src/lib/library/repos-1213-ids.ts"), "utf8");
        expect(fuente).not.toMatch(/repos-libreria-1213\.json["']/);
        expect(fuente).toMatch(/IDS_SIEMBRA_1213/);
    });
});

describe("tanda 1213 · cableado en la Librería, las actualizaciones y la siembra (LIB1213B/C)", () => {
    it("la tienda carga las fichas 1213 con import() dinámico (sin import estático del JSON) y muestra el bloque de decisiones", () => {
        const tienda = readFileSync(path.join(RAIZ, "src/components/library/package-store.tsx"), "utf8");
        expect(tienda).not.toMatch(/^\s*import[^;]*from\s+["'][^"']*repos-libreria-1213\.json["']/m);
        expect(tienda).toMatch(/import\(["']@\/lib\/library\/repos-1213["']\)/);
        expect(tienda).toMatch(/cargarFichas1213Perezosas/);
        expect(tienda).toMatch(/tanda-1213-decisiones/);
        for (const fn of [
            "cargarDecisiones1213",
            "cargarExcluidas1213",
            "cargarRevisar1213",
            "cargarSinRepo1213",
            "cargarDuplicadas1213",
            "cargarLicenciasVerificadas1213",
        ]) {
            expect(tienda, fn).toContain(fn);
        }
    });

    it("la ruta de actualizaciones pide las fichas 1213 y las sigue por commits contra GitHub", () => {
        const ruta = readFileSync(path.join(RAIZ, "src/app/api/library/actualizaciones/route.ts"), "utf8");
        expect(ruta).toMatch(/import \{ cargarFichas1213 \} from "@\/lib\/library\/repos-1213"/);
        expect(ruta).toMatch(/await cargarFichas1213\(\)/);
        expect(ruta).toMatch(/\.\.\.fichas1213/);
    });

    it("la siembra ofrece las 63 «siempre» (SEED_VERSION 30) sin repetir ids", async () => {
        const { RECOMMENDED_PACKAGE_IDS, SEED_VERSION } = await import("../defaults-seed");
        expect(SEED_VERSION).toBe(31 + IDS_SIEMBRA_APROBADAS.length); // v31: Magnitude (REP1222A)
        for (const id of IDS_SIEMBRA_1213) {
            expect(RECOMMENDED_PACKAGE_IDS, id).toContain(id);
        }
        expect(new Set(RECOMMENDED_PACKAGE_IDS).size).toBe(RECOMMENDED_PACKAGE_IDS.length);
        const siembra = readFileSync(path.join(RAIZ, "src/lib/library/defaults-seed.ts"), "utf8");
        expect(siembra).toMatch(/IDS_SIEMBRA_1213/);
        expect(siembra).toMatch(/import\("\.\/repos-1213"\)/);
        expect(siembra).toMatch(/cargarFichas1213\(\)/);
    });

    it("ninguna ficha 1213 entra estática en packages.ts (el JSON no cuelga del layout raíz)", () => {
        const paquetes = readFileSync(path.join(RAIZ, "src/lib/library/packages.ts"), "utf8");
        expect(paquetes).not.toMatch(/repos-1213/);
        expect(paquetes).not.toMatch(/repos-libreria-1213/);
    });
});
