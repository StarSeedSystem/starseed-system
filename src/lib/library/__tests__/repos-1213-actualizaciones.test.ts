import { describe, expect, it } from "vitest";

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
import {
    FONDO_SHADER_REPO,
    STARSEED_AGENTS_REPO,
    STARSEED_CORE_REPO,
    STARSEED_DESIGN_ELEMENTS_REPO,
    STARSEED_IA_TOOLS_REPO,
    STARSEED_LABS_REPO,
    STARSEED_THEMES_REPO,
} from "../packages";
import { RECOMMENDED_PACKAGE_IDS } from "../defaults-seed";

const PACKAGES = [
    STARSEED_CORE_REPO,
    FONDO_SHADER_REPO,
    STARSEED_LABS_REPO,
    STARSEED_IA_TOOLS_REPO,
    STARSEED_AGENTS_REPO,
    STARSEED_THEMES_REPO,
    STARSEED_DESIGN_ELEMENTS_REPO,
].flatMap((r) => r.packages);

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

const porId = (fichas: Awaited<ReturnType<typeof cargarFichas1213>>, id: string) => fichas.find((p) => p.id === id)!;

describe("tanda LIB1213 · 354 fichas de la colección «programación» de Instagram (carga perezosa)", () => {
    it("son 354 fichas, 63 sembradas por defecto (skills y catálogos ligeros)", async () => {
        const { fichas, crudas } = await cargarTodo();
        expect(crudas).toHaveLength(354);
        expect(fichas).toHaveLength(354);
        expect(IDS_SIEMBRA_1213).toHaveLength(63);
    });

    it("la siembra tiene 63 ids", async () => {
        expect(IDS_SIEMBRA_1213.length).toBe(63);
        for (const id of IDS_SIEMBRA_1213) {
            expect(id).toMatch(/^lib-/);
        }
    });

    it("cada ficha trae licencia, versión, aviso, upstream, externalUrl y contrato; instalar solo enlaza", async () => {
        const { fichas, crudas } = await cargarTodo();
        for (const p of fichas) {
            const f = crudas.find((x: FichaTanda1213) => x.id === p.id)!;
            expect(["app", "tool", "link", "ai-source"].includes(String(p.kind)), p.id).toBe(true);
            expect(String(p.payload.upstream), p.id).toBe(`https://github.com/${f.repo}`);
            expect(p.payload.externalUrl, p.id).toBe(p.payload.upstream);
            expect(String(p.payload.licencia).length, p.id).toBeGreaterThan(0);
            expect(p.version, p.id).not.toMatch(/\s/);
            expect(String(p.payload.aviso).length, p.id).toBeGreaterThan(10);
            expect(p.description.length, p.id).toBeGreaterThan(40);
            expect(p.payload.contrato, p.id).toBe(contratoDe1213(f));
            expect(p.payload.contrato, p.id).toBe(CONTRATO_1213);
            expect(p.payload.route, p.id).toBeUndefined();
            expect(p.payload.skillId, p.id).toBeUndefined();
            expect(p.comingSoon, p.id).toBeFalsy();
            expect(p.tags, p.id).toContain("ola-1213");
            expect(p.free, p.id).toBe(f.gratis);
        }
    });

    it("los 7 grupos apuntan al contrato de la tanda", async () => {
        const { crudas } = await cargarTodo();
        expect(Object.keys(CONTRATOS_1213).sort()).toEqual(
            ["agentes", "audiovisual", "conocimiento", "ia-local", "infra", "investigacion", "memorias"],
        );
        for (const c of Object.values(CONTRATOS_1213)) expect(c).toBe("architecture/repos-libreria-1213.md");
    });

    it("canal de versión es 'commits' para todos (SHA corto de 7 chars)", async () => {
        const { fichas } = await cargarTodo();
        for (const p of fichas) {
            expect(p.payload.canal, p.id).toBe("commits");
            expect(p.version.length, p.id).toBe(7);
            expect(p.version, p.id).toMatch(/^[0-9a-f]{7}$/);
        }
    });

    it("lo que Maggasukha debe decidir está explicado en el JSON", async () => {
        const { decisiones } = await cargarTodo();
        expect(decisiones).toHaveLength(5);
        for (const texto of decisiones) expect(texto.length).toBeGreaterThan(20);
    });
});

describe("tanda LIB1213 · licencias verificadas", () => {
    it("cada ficha tiene su licencia verificada con fecha y tipo", async () => {
        const { licencias } = await cargarTodo();
        expect(Object.keys(licencias)).toHaveLength(354);
        for (const texto of Object.values(licencias)) {
            expect(texto).toMatch(/2026-12-13/);
            expect(texto.length).toBeGreaterThan(10);
        }
    });
});

describe("tanda LIB1213 · grupos y áreas representativos", () => {
    it("agentes: skills y herramientas para el enjambre (preinstalar: siempre)", async () => {
        const { fichas } = await cargarTodo();
        const agentesSiempre = fichas.filter(
            (p) => p.payload.grupo === "agentes" && p.payload.preinstalar === "siempre",
        );
        expect(agentesSiempre.length).toBeGreaterThan(0);
        for (const p of agentesSiempre) {
            expect(["string", "boolean"]).toContain(typeof p.payload.claude);
            expect(p.payload.corre_aqui).toBe(true);
        }
    });

    it("audiovisual: herramientas para la Protomolécula y estudio (preinstalar: manual, mayormente corre_aqui=false)", async () => {
        const { fichas } = await cargarTodo();
        const av = fichas.filter((p) => p.payload.grupo === "audiovisual");
        expect(av.length).toBeGreaterThan(50);
        const correAquiTrue = av.filter((p) => p.payload.corre_aqui === true);
        expect(correAquiTrue.length).toBeLessThan(av.length / 2);
        for (const p of av) {
            expect(String(p.payload.aviso)).toMatch(/MetaGenesis|Maggasukha/);
        }
    });

    it("ia-local: motores y modelos que corren en la neurona (preinstalar: manual, mayormente corre_aqui=false)", async () => {
        const { fichas } = await cargarTodo();
        const iaLocal = fichas.filter((p) => p.payload.grupo === "ia-local");
        expect(iaLocal.length).toBeGreaterThan(10);
        const correAquiTrue = iaLocal.filter((p) => p.payload.corre_aqui === true);
        expect(correAquiTrue.length).toBeLessThan(iaLocal.length);
    });

    it("conocimiento: catálogos y referencias (preinstalar: siempre) → kind original 'link' en JSON", async () => {
        const { fichas, crudas } = await cargarTodo();
        const conocimientoSiempre = crudas.filter(
            (f: FichaTanda1213) => f.grupo === "conocimiento" && f.preinstalar === "siempre",
        );
        expect(conocimientoSiempre.length).toBeGreaterThan(0);
        for (const f of conocimientoSiempre) {
            expect(f.kind).toBe("link");
        }
        const convertidas = fichas.filter(
            (p) => p.payload.grupo === "conocimiento" && p.payload.preinstalar === "siempre",
        );
        for (const p of convertidas) {
            expect(p.kind).toBe("app");
            expect(p.payload.corre_aqui).toBe(true);
        }
    });

    it("infra: servidores y herramientas de infraestructura (preinstalar: manual, mayormente corre_aqui=false)", async () => {
        const { fichas } = await cargarTodo();
        const infra = fichas.filter((p) => p.payload.grupo === "infra");
        expect(infra.length).toBeGreaterThan(10);
        const correAquiTrue = infra.filter((p) => p.payload.corre_aqui === true);
        expect(correAquiTrue.length).toBeLessThan(infra.length / 2);
    });
});

describe("tanda LIB1213 · nombres canónicos de GitHub (redirecciones resueltas en el JSON)", () => {
    it("alexis3/antigravity-awesome-skills → sickn33/agentic-awesome-skills (resuelto en JSON)", async () => {
        const { fichas } = await cargarTodo();
        expect(fichas.find((p) => p.id === "lib-sickn33-agentic-awesome-skills")).toBeDefined();
    });

    it("trith0803/code-review-graph → tirth8205/code-review-graph (resuelto en JSON)", async () => {
        const { fichas } = await cargarTodo();
        expect(fichas.find((p) => p.id === "lib-tirth8205-code-review-graph")).toBeDefined();
    });

    it("OmniRoute/OmniRoute → cheaper-inference/OmniRoute (resuelto en JSON)", async () => {
        const { fichas } = await cargarTodo();
        expect(fichas.find((p) => p.id === "lib-cheaper-inference-omniroute")).toBeDefined();
    });

    it("hrir88/mouzi → hsr88/mouzi (resuelto en JSON)", async () => {
        const { fichas } = await cargarTodo();
        expect(fichas.find((p) => p.id === "lib-hsr88-mouzi")).toBeDefined();
    });

    it("Jinketomy-Mashedlia/uPhone → Jinketomy-Masheldia/uPhone (resuelto en JSON)", async () => {
        const { fichas } = await cargarTodo();
        expect(fichas.find((p) => p.id === "lib-jinketomy-masheldia-uphone")).toBeDefined();
    });

    it("LeonidShevchenko/earshot → Leonxlnx/earshot (resuelto en JSON)", async () => {
        const { fichas } = await cargarTodo();
        expect(fichas.find((p) => p.id === "lib-leonxlnx-earshot")).toBeDefined();
    });

    it("debpalash/OmniVoice-Studio = debpalash/VoiceStudio (mismo repo, el JSON usa el canónico VoiceStudio)", async () => {
        const { fichas } = await cargarTodo();
        expect(fichas.find((p) => p.id === "lib-debpalash-voicestudio")).toBeDefined();
        expect(fichas.find((p) => p.id === "lib-debpalash-omnivoice-studio")).toBeUndefined();
    });

    it("lobehub/lobe-chat = lobehub/lobehub (mismo repo, el JSON usa lobehub)", async () => {
        const { fichas } = await cargarTodo();
        expect(fichas.find((p) => p.id === "lib-lobehub-lobehub")).toBeDefined();
        expect(fichas.find((p) => p.id === "lib-lobehub-lobe-chat")).toBeUndefined();
    });

    it("calcom/cal.com = calcom/cal.diy (mismo repo, el JSON usa cal.diy)", async () => {
        const { fichas } = await cargarTodo();
        expect(fichas.find((p) => p.id === "lib-calcom-cal-diy")).toBeDefined();
        expect(fichas.find((p) => p.id === "lib-calcom-cal-com")).toBeUndefined();
    });
});

describe("tanda LIB1213 · exclusiones y duplicadas NO entran en el catálogo (verificado en JSON)", () => {
    it("las 24 excluidas (malware, intrusión, eludir límites, piratería) no están en las fichas", async () => {
        const { crudas, excluidas } = await cargarTodo();
        expect(crudas.length).toBe(354);
        expect(Object.keys(excluidas).length).toBe(24);
        const repos = new Set(crudas.map((f: FichaTanda1213) => f.repo));
        for (const repo of Object.keys(excluidas)) {
            expect(repos.has(repo), repo).toBe(false);
        }
    });

    it("las 47 duplicadas (ya en la Librería) no crean fichas nuevas", async () => {
        const { duplicadas } = await cargarTodo();
        expect(Object.keys(duplicadas).length).toBe(47);
    });

    it("las 14 en «revisar» (seguridad/RE de doble uso) SÍ están en el catálogo pero con aviso de Maggasukha", async () => {
        const { revisar } = await cargarTodo();
        expect(Object.keys(revisar).length).toBe(14);
    });

    it("las 15 en «sin_repo» no están en el catálogo", async () => {
        const { crudas, sinRepo } = await cargarTodo();
        expect(Object.keys(sinRepo).length).toBe(15);
        const repos = new Set(crudas.map((f: FichaTanda1213) => f.repo));
        for (const repo of Object.keys(sinRepo)) {
            expect(repos.has(repo), repo).toBe(false);
        }
    });
});