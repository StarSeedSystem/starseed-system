import { describe, expect, it, vi } from "vitest";

import { allPackages, VALID_KINDS } from "../packages";
import {
    cargarDecisiones1213,
    cargarDuplicadas1213,
    cargarExcluidas1213,
    cargarFichas1213,
    cargarLicenciasVerificadas1213,
    cargarRevisar1213,
    cargarSinRepo1213,
    cargarTanda1213,
} from "../repos-1213";
import { CONTRATO_1213, IDS_SIEMBRA_1213 } from "../repos-1213-ids";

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

describe("tanda 1213 · catálogo con carga perezosa", () => {
    it("carga 354 fichas con ids únicos que no chocan con packages.ts", async () => {
        const { fichas, crudas } = await cargarTodo();
        expect(crudas).toHaveLength(354);
        expect(fichas).toHaveLength(354);
        const ids = fichas.map((ficha) => ficha.id);
        expect(new Set(ids).size).toBe(ids.length);
        const idsExistentes = new Set(allPackages().map((ficha) => ficha.id));
        expect(ids.filter((id) => idsExistentes.has(id))).toEqual([]);
    });

    it("no incluye repos de excluidas, revisar ni sin_repo", async () => {
        const { crudas, excluidas, revisar, sinRepo } = await cargarTodo();
        const repos = new Set(crudas.map((ficha) => ficha.repo));
        for (const lista of [excluidas, revisar, sinRepo]) {
            for (const repo of Object.keys(lista)) {
                expect(repos.has(repo), repo).toBe(false);
            }
        }
    });

    it("cada ficha conserva licencia, version_actual y la URL canónica de GitHub", async () => {
        const { fichas, crudas } = await cargarTodo();
        expect(fichas.map((ficha) => ficha.id)).toEqual(crudas.map((ficha) => ficha.id));
        for (const ficha of fichas) {
            const original = crudas.find((dato) => dato.id === ficha.id)!;
            expect(VALID_KINDS, ficha.id).toContain(ficha.kind);
            expect(original.licencia.trim().length, ficha.id).toBeGreaterThan(0);
            expect(ficha.payload.licencia, ficha.id).toBe(original.licencia);
            expect(original.version_actual.trim().length, ficha.id).toBeGreaterThan(0);
            expect(ficha.payload.versionPublicada, ficha.id).toBe(original.version_actual);
            const url = `https://github.com/${original.repo}`;
            expect(ficha.payload.upstream, ficha.id).toBe(url);
            expect(ficha.payload.externalUrl, ficha.id).toBe(url);
        }
    });

    it("mantiene las secciones de decisiones y repos no instalables", async () => {
        const { decisiones, excluidas, revisar, sinRepo, duplicadas, licencias } = await cargarTodo();
        expect(decisiones).toHaveLength(5);
        expect(Object.keys(excluidas)).toHaveLength(24);
        expect(Object.keys(revisar)).toHaveLength(14);
        expect(Object.keys(sinRepo)).toHaveLength(15);
        expect(Object.keys(duplicadas)).toHaveLength(47);
        expect(Object.keys(licencias)).toHaveLength(354);
    });

    it("los ids de siembra coinciden con preinstalar «siempre» y no se repiten", async () => {
        const { crudas } = await cargarTodo();
        const esperados = crudas.filter((ficha) => ficha.preinstalar === "siempre").map((ficha) => ficha.id);
        expect(esperados).toHaveLength(63);
        expect([...IDS_SIEMBRA_1213]).toEqual(esperados);
        expect(new Set(IDS_SIEMBRA_1213).size).toBe(IDS_SIEMBRA_1213.length);
        expect(CONTRATO_1213).toBe("architecture/repos-libreria-1213.md");
    });

    it("no importa el JSON de forma estática: el import() ocurre al pedir las fichas", async () => {
        const fabrica = vi.fn(() => ({
            default: {
                paquetes: [],
                decisiones: [],
                licencias_verificadas: {},
                excluidas: {},
                revisar: {},
                sin_repo: {},
                duplicadas: {},
            },
        }));
        vi.resetModules();
        vi.doMock("../../../../config/repos-libreria-1213.json", fabrica);
        try {
            const modulo = await import("../repos-1213");
            expect(fabrica).not.toHaveBeenCalled();
            await modulo.cargarFichas1213();
            expect(fabrica).toHaveBeenCalledTimes(1);
        } finally {
            vi.doUnmock("../../../../config/repos-libreria-1213.json");
            vi.resetModules();
        }
    });
});
