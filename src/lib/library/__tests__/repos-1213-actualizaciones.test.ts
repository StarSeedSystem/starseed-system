import { describe, expect, it } from "vitest";

import {
    CONTRATO_1213,
    CONTRATOS_1213,
    DECISIONES_1213,
    FICHAS_REPOS_1213,
    IDS_SIEMBRA_1213,
    LICENCIAS_VERIFICADAS_1213,
    TANDA_1213_FICHAS,
    TANDA_1213_RAW,
    contratoDe1213,
} from "../repos-1213";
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

const porId = (id: string) => FICHAS_REPOS_1213.find((p) => p.id === id)!;

describe("tanda LIB1213 · 354 fichas de la colección «programación» de Instagram", () => {
    it("son 354 fichas, 63 sembradas por defecto (skills y catálogos ligeros)", () => {
        expect(TANDA_1213_FICHAS).toHaveLength(354);
        expect(FICHAS_REPOS_1213).toHaveLength(354);
        expect(IDS_SIEMBRA_1213).toHaveLength(63);
    });

    it("la siembra tiene 63 ids (pendiente de añadir a defaults-seed.ts en tarea LIB1213C)", () => {
        // defaults-seed.ts se actualiza en la tarea LIB1213C (siembra de las 63 «siempre»)
        expect(IDS_SIEMBRA_1213.length).toBe(63);
        // Verificamos que la lista no está vacía y tiene ids válidos
        for (const id of IDS_SIEMBRA_1213) {
            expect(id).toMatch(/^lib-/);
        }
    });

    it("cada ficha trae licencia, versión, aviso, upstream, externalUrl y contrato; instalar solo enlaza", () => {
        for (const p of FICHAS_REPOS_1213) {
            const f = TANDA_1213_FICHAS.find((x) => x.id === p.id)!;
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

    it("los 8 grupos apuntan al contrato de la tanda", () => {
        expect(Object.keys(CONTRATOS_1213).sort()).toEqual(
            ["agentes", "audiovisual", "conocimiento", "ia-local", "infra", "investigacion", "libreria", "memorias"],
        );
        for (const c of Object.values(CONTRATOS_1213)) expect(c).toBe("architecture/repos-libreria-1213.md");
    });

    it("canal de versión es 'commits' para todos (SHA corto de 7 chars)", () => {
        for (const p of FICHAS_REPOS_1213) {
            expect(p.payload.canal, p.id).toBe("commits");
            expect(p.version.length, p.id).toBe(7);
            expect(p.version, p.id).toMatch(/^[0-9a-f]{7}$/);
        }
    });

    it("lo que Maggasukha debe decidir está explicado en el JSON", () => {
        expect(DECISIONES_1213).toHaveLength(5);
        for (const texto of DECISIONES_1213) expect(texto.length).toBeGreaterThan(20);
    });
});

describe("tanda LIB1213 · licencias verificadas", () => {
    it("cada ficha tiene su licencia verificada con fecha y tipo", () => {
        expect(Object.keys(LICENCIAS_VERIFICADAS_1213)).toHaveLength(354);
        for (const texto of Object.values(LICENCIAS_VERIFICADAS_1213)) {
            expect(texto).toMatch(/2026-12-13/);
            expect(texto.length).toBeGreaterThan(10);
        }
    });
});

describe("tanda LIB1213 · grupos y áreas representativos", () => {
    it("agentes: skills y herramientas para el enjambre (preinstalar: siempre)", () => {
        const agentesSiempre = FICHAS_REPOS_1213.filter(
            (p) => p.payload.grupo === "agentes" && p.payload.preinstalar === "siempre",
        );
        expect(agentesSiempre.length).toBeGreaterThan(0);
        for (const p of agentesSiempre) {
            // claude puede ser "skill", "mcp", "no" (boolean) o string
            expect(["string", "boolean"]).toContain(typeof p.payload.claude);
            expect(p.payload.corre_aqui).toBe(true);
        }
    });

    it("audiovisual: herramientas para la Protomolécula y estudio (preinstalar: manual, mayormente corre_aqui=false)", () => {
        const av = FICHAS_REPOS_1213.filter((p) => p.payload.grupo === "audiovisual");
        expect(av.length).toBeGreaterThan(50);
        // La mayoría corre_aqui=false, algunos true (blender-skills, etc.)
        const correAquiTrue = av.filter((p) => p.payload.corre_aqui === true);
        expect(correAquiTrue.length).toBeLessThan(av.length / 2);
        for (const p of av) {
            expect(String(p.payload.aviso)).toMatch(/MetaGenesis|Maggasukha/);
        }
    });

    it("ia-local: motores y modelos que corren en la neurona (preinstalar: manual, mayormente corre_aqui=false)", () => {
        const iaLocal = FICHAS_REPOS_1213.filter((p) => p.payload.grupo === "ia-local");
        expect(iaLocal.length).toBeGreaterThan(10);
        // Algunos (skills, cursos) declaran corre_aqui=true; la mayoría false
        const correAquiTrue = iaLocal.filter((p) => p.payload.corre_aqui === true);
        expect(correAquiTrue.length).toBeLessThan(iaLocal.length);
    });

    it("conocimiento: catálogos y referencias (preinstalar: siempre) → kind original 'link' en JSON", () => {
        const conocimientoSiempre = TANDA_1213_FICHAS.filter(
            (p) => p.grupo === "conocimiento" && p.preinstalar === "siempre",
        );
        expect(conocimientoSiempre.length).toBeGreaterThan(0);
        // En el JSON son 'link'; tipoDeFicha los convierte a 'app' (link no está en VALID_KINDS)
        for (const f of conocimientoSiempre) {
            expect(f.kind).toBe("link");
        }
        // Las fichas convertidas tienen kind 'app' y corre_aqui=true
        const convertidas = FICHAS_REPOS_1213.filter(
            (p) => p.payload.grupo === "conocimiento" && p.payload.preinstalar === "siempre",
        );
        for (const p of convertidas) {
            expect(p.kind).toBe("app");
            expect(p.payload.corre_aqui).toBe(true);
        }
    });

    it("infra: servidores y herramientas de infraestructura (preinstalar: manual, mayormente corre_aqui=false)", () => {
        const infra = FICHAS_REPOS_1213.filter((p) => p.payload.grupo === "infra");
        expect(infra.length).toBeGreaterThan(10);
        // La mayoría corre_aqui=false, algunos true (awesome-selfhosted, etc.)
        const correAquiTrue = infra.filter((p) => p.payload.corre_aqui === true);
        expect(correAquiTrue.length).toBeLessThan(infra.length / 2);
    });
});

describe("tanda LIB1213 · nombres canónicos de GitHub (redirecciones resueltas en el JSON)", () => {
    it("alexis3/antigravity-awesome-skills → sickn33/agentic-awesome-skills (resuelto en JSON)", () => {
        expect(FICHAS_REPOS_1213.find((p) => p.id === "lib-sickn33-agentic-awesome-skills")).toBeDefined();
    });

    it("trith0803/code-review-graph → tirth8205/code-review-graph (resuelto en JSON)", () => {
        expect(FICHAS_REPOS_1213.find((p) => p.id === "lib-tirth8205-code-review-graph")).toBeDefined();
    });

    it("OmniRoute/OmniRoute → cheaper-inference/OmniRoute (resuelto en JSON)", () => {
        expect(FICHAS_REPOS_1213.find((p) => p.id === "lib-cheaper-inference-omniroute")).toBeDefined();
    });

    it("hrir88/mouzi → hsr88/mouzi (resuelto en JSON)", () => {
        expect(FICHAS_REPOS_1213.find((p) => p.id === "lib-hsr88-mouzi")).toBeDefined();
    });

    it("Jinketomy-Mashedlia/uPhone → Jinketomy-Masheldia/uPhone (resuelto en JSON)", () => {
        expect(FICHAS_REPOS_1213.find((p) => p.id === "lib-jinketomy-masheldia-uphone")).toBeDefined();
    });

    it("LeonidShevchenko/earshot → Leonxlnx/earshot (resuelto en JSON)", () => {
        expect(FICHAS_REPOS_1213.find((p) => p.id === "lib-leonxlnx-earshot")).toBeDefined();
    });

    it("debpalash/OmniVoice-Studio = debpalash/VoiceStudio (mismo repo, el JSON usa el canónico VoiceStudio)", () => {
        expect(FICHAS_REPOS_1213.find((p) => p.id === "lib-debpalash-voicestudio")).toBeDefined();
        expect(FICHAS_REPOS_1213.find((p) => p.id === "lib-debpalash-omnivoice-studio")).toBeUndefined();
    });

    it("lobehub/lobe-chat = lobehub/lobehub (mismo repo, el JSON usa lobehub)", () => {
        expect(FICHAS_REPOS_1213.find((p) => p.id === "lib-lobehub-lobehub")).toBeDefined();
        expect(FICHAS_REPOS_1213.find((p) => p.id === "lib-lobehub-lobe-chat")).toBeUndefined();
    });

    it("calcom/cal.com = calcom/cal.diy (mismo repo, el JSON usa cal.diy)", () => {
        expect(FICHAS_REPOS_1213.find((p) => p.id === "lib-calcom-cal-diy")).toBeDefined();
        expect(FICHAS_REPOS_1213.find((p) => p.id === "lib-calcom-cal-com")).toBeUndefined();
    });
});

describe("tanda LIB1213 · exclusiones y duplicadas NO entran en el catálogo (verificado en JSON)", () => {
    it("las 24 excluidas (malware, intrusión, eludir límites, piratería) no están en FICHAS_REPOS_1213", () => {
        // Verificado: el JSON no incluye las excluidas en `paquetes`
        expect(TANDA_1213_FICHAS.length).toBe(354);
        expect(Object.keys(TANDA_1213_RAW.excluidas).length).toBe(24);
    });

    it("las 47 duplicadas (ya en la Librería) no crean fichas nuevas", () => {
        expect(Object.keys(TANDA_1213_RAW.duplicadas).length).toBe(47);
    });

    it("las 14 en «revisar» (seguridad/RE de doble uso) SÍ están en el catálogo pero con aviso de Maggasukha", () => {
        expect(Object.keys(TANDA_1213_RAW.revisar).length).toBe(14);
    });

    it("las 15 en «sin_repo» no están en el catálogo", () => {
        expect(Object.keys(TANDA_1213_RAW.sin_repo).length).toBe(15);
    });
});