import { readFileSync } from "node:fs";
import * as path from "node:path";
import { describe, expect, it } from "vitest";

import { allPackages, VALID_KINDS, type LibraryPackage } from "../packages";
import {
    FICHAS_REPOS_1217,
    IDS_SIEMBRA_1217,
    cargarTanda1217,
    contratoDe1217,
    CONTRATO_1217,
    CONTRATOS_1217,
    DECISIONES_1217,
    LICENCIAS_VERIFICADAS_1217,
    type FichaTanda1217,
} from "../repos-1217";

const RAIZ = path.resolve(__dirname, "../../../..");

const PACKAGES: LibraryPackage[] = allPackages();

describe("tanda 1217b · freefall (1 ficha nueva)", () => {
    it("freefall ficha registrada en FICHAS_REPOS_1217", () => {
        const ids = FICHAS_REPOS_1217.map((p) => p.id);
        expect(ids).toContain("lib-walidboulanouar-freefall");
    });

    it("freefall metadatos en FICHAS_REPOS_1217", () => {
        const f = FICHAS_REPOS_1217.find((p) => p.id === "lib-walidboulanouar-freefall")!;
        expect(f.payload.licencia).toBe("MIT");
        expect(f.payload.preinstalar).toBe("siempre");
        expect(f.free).toBe(true);
        expect(f.payload.gratisMotivo).toContain("MIT");
    });

    it("freefall sin chocar con packages.ts", () => {
        const id = "lib-walidboulanouar-freefall";
        expect(PACKAGES.filter((p) => p.id === id)).toHaveLength(0);
    });

    it("freefall kind app (tool convertido por tipoDeFicha)", () => {
        expect(FICHAS_REPOS_1217.find((p) => p.id === "lib-walidboulanouar-freefall")!.kind).toBe("app");
    });

    it("freefall tiene upstream y externalUrl en payload", () => {
        const f = FICHAS_REPOS_1217.find((p) => p.id === "lib-walidboulanouar-freefall")!;
        expect(f.payload.upstream).toBe(`https://github.com/walidboulanouar/freefall`);
        expect(f.payload.externalUrl).toBe(f.payload.upstream);
    });

    it("freefall datos desde raw tanda", () => {
        const crudas = cargarTanda1217();
        const f = crudas.find((x: FichaTanda1217) => x.id === "lib-walidboulanouar-freefall")!;
        expect(f.licencia).toBe("MIT");
        expect(f.version_actual).toBe("0.3.0");
        expect(f.canal).toBe("commits");
        expect(f.efecto).toBe("HERRAMIENTA-AGENTE");
        expect(f.preinstalar).toBe("siempre");
        expect(f.claude).toBe("no");
        expect(f.gratis).toBe(true);
        expect(f.gratis_motivo).toContain("MIT");
    });

    it("freefall area y grupo desde raw tanda", () => {
        const crudas = cargarTanda1217();
        const f = crudas.find((x: FichaTanda1217) => x.id === "lib-walidboulanouar-freefall")!;
        expect(f.area).toContain("agentes");
        expect(f.grupo).toBe("agentes");
    });

    it("freefall sourceRepoId y author", () => {
        const f = FICHAS_REPOS_1217.find((p) => p.id === "lib-walidboulanouar-freefall")!;
        expect(f.sourceRepoId).toBe("starseed-labs");
        expect(f.author).toBe("walidboulanouar");
    });

    it("freefall tags incluye ola-1217", () => {
        const f = FICHAS_REPOS_1217.find((p) => p.id === "lib-walidboulanouar-freefall")!;
        expect(f.tags).toContain("ola-1217");
    });
});

describe("tanda 1217b · cableado siembra", () => {
    it("freefall en RECOMMENDED_PACKAGE_IDS", async () => {
        const { RECOMMENDED_PACKAGE_IDS, SEED_VERSION } = await import("../defaults-seed");
        expect(SEED_VERSION).toBe(29);
        expect(RECOMMENDED_PACKAGE_IDS).toContain("lib-walidboulanouar-freefall");
    });
});
