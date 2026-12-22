import { describe, expect, it, vi } from "vitest";
import { OS_ROUTES, parseDirectives, listActionNames } from "@/lib/aurora/actions";
import { resolverNeurona } from "../control-por-nombre";
import { elegirHerramienta, HERRAMIENTAS_RED, navegar, pistaParaPrompt, type HerramientaOs, type Motor } from "../elegir";
import { conLaya, reunirHerramientas } from "../pista";

const h = (id: string, claves: string[]): HerramientaOs => ({ id, nombre: id, para: `Para ${id}`, claves, directiva: navegar(`/${id}`), origen: "os" });
const dos = [h("alfa", ["papel"]), h("beta", ["papel"])];
const voto = (id: string, confianza: number): Motor => async () => ({ id, confianza });

describe("elegirHerramienta", () => {
    it("lo claro lo resuelve la regla, sin preguntar a ningún modelo", async () => {
        const laya = vi.fn();
        const e = await elegirHerramienta("Quiero controlar mi Maggabox", HERRAMIENTAS_RED, { laya });
        expect([e.elegida?.id, e.capa]).toEqual(["red-control-remoto", "regla"]);
        expect((await elegirHerramienta("envía el archivo a la tableta", HERRAMIENTAS_RED, { laya })).elegida?.id).toBe("red-enviar");
        expect(laya).not.toHaveBeenCalled();
    });
    it("una charla no despierta nada", async () => {
        const laya = vi.fn();
        for (const f of ["¿Qué es una antena?", "hola", ""]) expect((await elegirHerramienta(f, HERRAMIENTAS_RED, { laya })).candidatas).toEqual([]);
        expect(laya).not.toHaveBeenCalled();
    });
    it("con duda deciden Needle y Laya: valen si coinciden o si la que manda está segura", async () => {
        const pide = (m: { needle?: Motor; laya?: Motor }) => elegirHerramienta("abre el papel", dos, m, 30);
        expect(await pide({ needle: voto("beta", 0.2), laya: voto("beta", 0.3) })).toMatchObject({ elegida: { id: "beta" }, capa: "ambos" });
        expect(await pide({ needle: voto("alfa", 0.9), laya: voto("beta", 0.8) })).toMatchObject({ elegida: { id: "beta" }, capa: "laya" });
        expect(await pide({ needle: voto("alfa", 0.9) })).toMatchObject({ elegida: { id: "alfa" }, capa: "needle" });
        expect((await pide({ needle: voto("alfa", 0.9), laya: voto("beta", 0.4) })).elegida).toBeNull();
        expect((await pide({ laya: voto("ninguna", 0.95) })).elegida).toBeNull();
    });
    it("si las capas tardan o fallan, el turno sigue con la lista corta", async () => {
        const e = await elegirHerramienta("abre el papel", dos, { needle: () => new Promise(() => {}), laya: () => Promise.reject(new Error("caída")) }, 20);
        expect(e).toMatchObject({ elegida: null, capa: null });
        expect(pistaParaPrompt(e)).toMatch(/POSIBLES[\s\S]*alfa[\s\S]*beta/);
    });
});

describe("herramientas reunidas", () => {
    it("trae el OS, la red, la Biblioteca y MetaGenesis con directivas que existen", async () => {
        const todas = await reunirHerramientas();
        expect(new Set(todas.map((x) => x.origen))).toEqual(new Set(["os", "red", "biblioteca", "metagenesis"]));
        expect(todas.filter((x) => x.origen === "os")).toHaveLength(OS_ROUTES.length);
        const acciones = listActionNames();
        for (const x of todas) expect(acciones, x.id).toContain(parseDirectives(x.directiva)[0]?.name);
        expect((await elegirHerramienta("abre los procesos en marcha de MetaGenesis", todas)).elegida?.id).toBe("mg-procesos");
    });
});

describe("conLaya", () => {
    it("pregunta al servidor de esta neurona y lee la confianza calibrada", async () => {
        const pedir = vi.fn(async (_u: string, _i?: RequestInit) => new Response(JSON.stringify({ answers: { herramienta: { choice: "alfa", confidence: 0.1, answer_confidence: 0.7 } } })));
        expect(await conLaya(pedir as unknown as typeof fetch)("abre", dos)).toEqual({ id: "alfa", confianza: 0.7 });
        expect(pedir.mock.calls[0][0]).toBe("http://127.0.0.1:4480/v1/systemone");
        expect(Object.keys(JSON.parse(String(pedir.mock.calls[0][1]?.body)).questions.herramienta.criteria)).toEqual(["alfa", "beta", "ninguna"]);
    });
    it("sin ninguna puerta devuelve null", async () => expect(await conLaya((() => Promise.reject(new Error("x"))) as typeof fetch)("abre", dos)).toBeNull());
});

describe("resolverNeurona", () => {
    const l = [{ id: "1", nombre: "Maggabox" }, { id: "2", nombre: "MaggaBook" }];
    it("encuentra por nombre, pregunta si hay duda y no inventa", () => {
        expect(resolverNeurona("maggabox", l)).toEqual({ ok: true, id: "1", nombre: "Maggabox" });
        for (const p of ["magga", "", "nevera"]) expect(resolverNeurona(p, l)).toMatchObject({ ok: false, motivo: expect.stringContaining("Maggabox, MaggaBook") });
        expect(resolverNeurona("", [l[0]])).toMatchObject({ ok: true, id: "1" });
        expect(resolverNeurona("x", [])).toMatchObject({ ok: false });
    });
});
