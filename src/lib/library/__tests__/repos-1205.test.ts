import { describe, expect, it } from "vitest";

import {
    CONTRATO_1205,
    CONTRATOS_1205,
    DECISIONES_1205,
    FICHAS_REPOS_1205,
    IDS_SIEMBRA_1205,
    LICENCIAS_VERIFICADAS_1205,
    TANDA_1205_FICHAS,
    contratoDe1205,
} from "../repos-1205";

const porId = (id: string) => FICHAS_REPOS_1205.find((p) => p.id === id)!;

describe("tanda ARS1205 · 17 fichas del arsenal audiovisual", () => {
    it("son 17 fichas, 15 sembradas por defecto (gaze-correction y mmaudio NO)", () => {
        expect(TANDA_1205_FICHAS).toHaveLength(17);
        expect(FICHAS_REPOS_1205).toHaveLength(17);
        expect(IDS_SIEMBRA_1205).toHaveLength(15);
        expect(IDS_SIEMBRA_1205).not.toContain("lib-gaze-correction");
        expect(IDS_SIEMBRA_1205).not.toContain("lib-mmaudio");
    });

    it("cada ficha trae licencia, versión, aviso, upstream, externalUrl y contrato", () => {
        for (const p of FICHAS_REPOS_1205) {
            expect(p.kind, p.id).toBe("app");
            expect(String(p.payload.upstream), p.id).toMatch(/^https:\/\/github\.com\//);
            expect(p.payload.externalUrl, p.id).toBe(p.payload.upstream);
            expect(String(p.payload.licencia).length, p.id).toBeGreaterThan(0);
            expect(p.version, p.id).not.toMatch(/\s/);
            expect(String(p.payload.aviso).length, p.id).toBeGreaterThan(10);
            expect(p.description.length, p.id).toBeGreaterThan(40);
            expect(p.payload.contrato, p.id).toBe(contratoDe1205(TANDA_1205_FICHAS.find((f) => f.id === p.id)!));
            expect(p.payload.route, p.id).toBeUndefined();
            expect(p.payload.skillId, p.id).toBeUndefined();
            expect(p.comingSoon, p.id).toBeFalsy();
        }
    });

    it("el grupo audiovisual apunta al contrato del arsenal", () => {
        expect(CONTRATOS_1205.audiovisual).toBe("architecture/arsenal-audiovisual-1205.md");
        expect(CONTRATO_1205).toBe("architecture/arsenal-audiovisual-1205.md");
        expect(porId("lib-lemo-opuscar").payload.contrato).toBe("architecture/arsenal-audiovisual-1205.md");
    });

    it("licencias NC y avisos de 'no activable' son visibles", () => {
        const gaze = porId("lib-gaze-correction");
        const mmaudio = porId("lib-mmaudio");
        expect(String(gaze.payload.licencia)).toMatch(/SIN LICENCIA|no activable/i);
        expect(String(gaze.payload.aviso)).toMatch(/NO ACTIVABLE|no activable/i);
        expect(String(mmaudio.payload.licencia)).toMatch(/CC BY-NC/);
        expect(String(mmaudio.payload.aviso)).toMatch(/NO ACTIVABLE|no activable|solo.*previz|no comercial/i);
    });

    it("ninguna ruta personal (/Users/) ni nombre de persona en aviso o descripción", () => {
        for (const p of FICHAS_REPOS_1205) {
            expect(String(p.payload.aviso), p.id).not.toMatch(/\/Users\//);
            expect(p.description, p.id).not.toMatch(/\/Users\//);
            // no nombres personales en textos visibles
            expect(String(p.payload.aviso), p.id).not.toMatch(/\bAlex\b/);
            expect(p.description, p.id).not.toMatch(/\bAlex\b/);
        }
    });

    it("canal de versión es 'commits' para todos", () => {
        for (const p of FICHAS_REPOS_1205) {
            expect(p.payload.canal, p.id).toBe("commits");
        }
    });

    it("lo que Maggasukha debe decidir está explicado en el JSON", () => {
        for (const texto of DECISIONES_1205) expect(texto.length).toBeGreaterThan(20);
    });
});

describe("tanda ARS1205 · licencias verificadas", () => {
    it("cada grupo tiene su licencia verificada con fecha y tipo", () => {
        expect(Object.keys(LICENCIAS_VERIFICADAS_1205)).toContain("audiovisual");
        for (const texto of Object.values(LICENCIAS_VERIFICADAS_1205)) {
            expect(texto).toMatch(/2026-12-05/);
            expect(texto.length).toBeGreaterThan(10);
        }
    });
});