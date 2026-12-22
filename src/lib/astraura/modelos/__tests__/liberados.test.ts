// REP1222F · la versión liberada solo se sugiere si sale del mismo modelo oficial, con licencia y huella.
import { describe, expect, it } from "vitest";

import { urlPermitida } from "../actualizar-catalogo";
import { buscarLiberada, claveOficial, leerCandidatos, masNuevaQueCabe, ordenarNuevas, urlBuscarLiberada, urlDetalle, urlLiberadasNuevas } from "../liberados";

const SHA = "a".repeat(64);
const fila = (id: string, base: string | string[], extra: object = {}) => ({
    id, downloads: 10, createdAt: "2026-03-08T00:00:00Z", tags: [...[base].flat().map((b) => `base_model:${b}`), "license:apache-2.0"], ...extra,
});
const ficha = (id: string, base: string, extra: object = {}) => ({
    ...fila(id, base), sha: "c0", gated: false, gguf: { chat_template: "{% if tools %}" },
    siblings: [{ rfilename: "x.mmproj-Q4_K_M.gguf", size: 1 }, { rfilename: "m.Q4_K_M.gguf", size: 2_707_514_688, lfs: { sha256: SHA, size: 2_707_514_688 } }], ...extra,
});
const BUENO = "mradermacher/Huihui-Qwen3.5-4B-abliterated-GGUF";
const PADRE = "huihui-ai/Huihui-Qwen3.5-4B-abliterated";
const red = (paginas: Record<string, unknown>) => async (u: string) => {
    if (!(u in paginas)) throw new Error(u);
    return JSON.stringify(paginas[u]);
};
const paginas = (lista: unknown[], extra: Record<string, unknown> = {}) => ({
    [urlBuscarLiberada("qwen3.5 4b")]: lista, [urlDetalle(BUENO)]: ficha(BUENO, PADRE), [urlDetalle(PADRE)]: fila(PADRE, "Qwen/Qwen3.5-4B"), ...extra,
});

describe("versiones liberadas", () => {
    it("reconoce el mismo modelo con el nombre de cada motor y no confunde un destilado", () => {
        for (const id of ["qwen3.5:4b", "ollama/qwen3.5:4b", "a1/ollama/qwen3.5:4b-instruct-q4_K_M", "Qwen3.5-4B-Q4_K_M.gguf", "hf.co/unsloth/Qwen3.5-4B-GGUF:Q4_K_M", BUENO, PADRE]) expect(claveOficial(id), id).toBe("qwen3.5-4b");
        expect(claveOficial("gemma4:e4b")).toBe(claveOficial("google/gemma-4-E4B-it"));
        expect(claveOficial("mradermacher/Huihui-Qwen3.5-4B-Claude-4.6-Opus-abliterated-GGUF")).not.toBe("qwen3.5-4b");
    });

    it("sugiere la que sale del mismo modelo oficial, con huella, tamaño y herramientas", async () => {
        const v = await buscarLiberada("qwen3.5:4b", red(paginas([fila("cualquiera/Qwen3.5-4B-abliterated-GGUF", "Qwen/Qwen3.5-4B", { downloads: 9e9 }), fila(BUENO, PADRE)])));
        expect(v).toMatchObject({ repo: BUENO, oficial: "Qwen/Qwen3.5-4B", licencia: "apache-2.0", sha256: SHA, herramientas: true, id: `hf.co/${BUENO}:Q4_K_M`, archivo: "m.Q4_K_M.gguf" });
        expect(v!.gb).toBeCloseTo(2.7, 1);
    });

    it("descarta lo que no tiene el origen en orden", () => {
        const malos = [
            fila(BUENO, [PADRE, "otro/Mezcla"]),
            fila(BUENO, "otro/Qwen3.5-4B-abliterated"),
            fila(BUENO, "Qwen/Qwen3.5-9B"),
            { ...fila(BUENO, PADRE), tags: [`base_model:${PADRE}`] },
            { ...fila(BUENO, PADRE), tags: [`base_model:${PADRE}`, "license:other"] },
            { ...fila(BUENO, PADRE), tags: ["license:apache-2.0"] },
        ];
        expect(leerCandidatos(JSON.stringify(malos))).toEqual([]);
        expect(leerCandidatos("<html>")).toEqual([]);
    });

    it("no sugiere si el liberador partió de otro sitio, si pide permiso o si falta la huella", async () => {
        const con = (extra: Record<string, unknown>) => buscarLiberada("qwen3.5:4b", red(paginas([fila(BUENO, PADRE)], extra)));
        expect(await con({ [urlDetalle(PADRE)]: fila(PADRE, "otro/Qwen3.5-4B") })).toBeNull();
        expect(await con({ [urlDetalle(BUENO)]: ficha(BUENO, PADRE, { gated: "manual" }) })).toBeNull();
        expect(await con({ [urlDetalle(BUENO)]: ficha(BUENO, PADRE, { siblings: [{ rfilename: "m.Q4_K_M.gguf", size: 5 }] }) })).toBeNull();
    });

    it("no busca para los que ya son liberados ni para BitNet, Bonsai o vectores", async () => {
        const nada = async () => { throw new Error("no debe salir a la red"); };
        for (const id of ["huihui_ai/qwen3.5-abliterated:4B", "bitnet-b1.58-2B-4T", "ternary-bonsai-4b", "qwen3-embedding:0.6b"]) expect(await buscarLiberada(id, nada)).toBeNull();
    });

    it("de lo nuevo elige la generación más alta que cabe en la memoria", async () => {
        const c = leerCandidatos(JSON.stringify([
            fila("huihui-ai/Huihui-Qwen4-35B-A3B-abliterated-GGUF", "Qwen/Qwen4-35B-A3B", { createdAt: "2026-12-09T00:00:00Z" }),
            fila(BUENO, PADRE),
            fila("huihui-ai/Huihui-Qwen3-4B-abliterated-GGUF", "Qwen/Qwen3-4B", { createdAt: "2026-06-01T00:00:00Z" }),
        ]));
        expect(ordenarNuevas(c, 6).map((x) => x.clave)).toEqual(["qwen3.5-4b"]);
        expect(ordenarNuevas(c, 40)[0].clave).toBe("qwen4-35b-a3b");
        expect((await masNuevaQueCabe(c, 6, red(paginas([]))))?.repo).toBe(BUENO);
        expect(await masNuevaQueCabe(c, 1, red({}))).toBeNull();
    });

    it("solo abre las direcciones de esta búsqueda", () => {
        for (const u of [urlBuscarLiberada("qwen3.5 4b"), urlLiberadasNuevas("huihui-ai"), urlDetalle(BUENO), urlDetalle(PADRE)]) expect(urlPermitida(u), u).toBe(true);
        for (const u of [`${urlBuscarLiberada("qwen")}&author=x`, urlDetalle("cualquiera/Qwen3.5-4B-abliterated-GGUF"), urlLiberadasNuevas("cualquiera"), "https://huggingface.co/api/models?search=otra", "https://huggingface.co/api/models/huihui-ai/../../whoami?blobs=true"]) expect(urlPermitida(u), u).toBe(false);
    });
});
