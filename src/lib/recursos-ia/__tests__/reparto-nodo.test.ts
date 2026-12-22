// @vitest-environment node
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { cumplirOrden, estadoReparto } from "../reparto-nodo-servidor";
import { leerOrden, nombreDeNodo } from "../reparto-nodo-tipos";

const conocidos = { modelos: [{ nombre: "qwen.gguf", gb: 1 }], nodos: ["starseed-a1", "starseed-maggabox"] };

describe("órdenes del reparto", () => {
    it("solo acepta modelos y nodos que este nodo ya conoce", () => {
        expect(leerOrden({ accion: "repartir", modelo: "qwen.gguf", ayudantes: ["starseed-a1", "starseed-a1"] }, conocidos)).toEqual({ accion: "repartir", modelo: "qwen.gguf", ayudantes: ["starseed-a1"] });
        for (const mala of [{ modelo: "../../etc/x.gguf", ayudantes: ["starseed-a1"] }, { modelo: "qwen.gguf", ayudantes: ["-oProxyCommand=x"] }, { modelo: "qwen.gguf", ayudantes: [] }, { modelo: "qwen.gguf" }])
            expect(leerOrden({ accion: "repartir", ...mala }, conocidos)).toHaveProperty("error");
        expect(leerOrden(null, conocidos)).toHaveProperty("error");
        expect(leerOrden({ accion: "servidor", encender: "si" }, conocidos)).toHaveProperty("error");
    });
    it("ofrecer solo admite los topes de la lista", () => {
        expect(leerOrden({ accion: "ofrecer", encender: true, solicitudesDia: 50 }, conocidos)).toEqual({ accion: "ofrecer", encender: true, solicitudesDia: 50 });
        expect(leerOrden({ accion: "ofrecer", encender: true, solicitudesDia: 1e9 }, conocidos)).toMatchObject({ solicitudesDia: 200 });
        expect(leerOrden({ accion: "ofrecer" }, conocidos)).toHaveProperty("error");
    });
    it("nombra los nodos sin el prefijo", () => expect(nombreDeNodo("starseed-maggabox")).toBe("Maggabox"));
});

describe("reparto en el nodo", () => {
    let casa: string;
    beforeEach(() => {
        casa = mkdtempSync(join(tmpdir(), "reparto-"));
        vi.stubEnv("HOME", casa);
        vi.stubEnv("STARSEED_ROOT", casa);
        vi.stubGlobal("fetch", vi.fn(async (u: string) => {
            if (u.endsWith("/salud")) return Response.json({ servicio: "servidor-ia" });
            if (u.includes("/motores")) return Response.json({ motores: [{ id: "a1", nombre: "A1", modelos: 2, par: true }, { id: "ollama", nombre: "Ollama", modelos: 0 }] });
            throw new Error("apagado");
        }));
        mkdirSync(join(casa, ".starseed/motores-ia/modelos"), { recursive: true });
        writeFileSync(join(casa, ".starseed/motores-ia/modelos/qwen.gguf"), "x");
        mkdirSync(join(casa, ".ssh"));
        writeFileSync(join(casa, ".ssh/config"), "Host starseed-a1\n  HostName 1.2.3.4\nHost *\nHost github.com\n");
        mkdirSync(join(casa, "servicios/servidor-ia/bin"), { recursive: true });
        writeFileSync(join(casa, "servicios/servidor-ia/bin/repartir.mjs"), 'console.error("repartir: no cabe."); setInterval(() => {}, 1000);');
    });
    afterEach(async () => {
        await cumplirOrden({ accion: "apagar" });
        vi.unstubAllEnvs();
        vi.unstubAllGlobals();
        rmSync(casa, { recursive: true, force: true });
    });

    it("enciende, se ve y se apaga", async () => {
        expect(await estadoReparto()).toMatchObject({ servidor: true, motores: [{ id: "a1", nodo: true }], modelos: [{ nombre: "qwen.gguf" }], nodos: ["starseed-a1"], reparto: null });
        await cumplirOrden({ accion: "repartir", modelo: "qwen.gguf", ayudantes: ["starseed-a1"] });
        expect((await estadoReparto()).reparto).toMatchObject({ modelo: "qwen.gguf", ayudantes: ["starseed-a1"], listo: false });
        await expect(cumplirOrden({ accion: "repartir", modelo: "qwen.gguf", ayudantes: ["starseed-a1"] })).rejects.toThrow("ya hay");
        await cumplirOrden({ accion: "apagar" });
        expect(await estadoReparto()).toMatchObject({ reparto: null });
        expect((await estadoReparto()).aviso).toBeUndefined();
    });

    it("prefiere las versiones liberadas de fábrica y se puede apagar", async () => {
        expect((await estadoReparto()).liberados).toBe(true);
        const orden = leerOrden({ accion: "preferir", liberados: false }, conocidos);
        expect(orden).toEqual({ accion: "preferir", liberados: false });
        if (!("error" in orden)) await cumplirOrden(orden);
        expect((await estadoReparto()).liberados).toBe(false);
        expect(leerOrden({ accion: "preferir", liberados: "no" }, conocidos)).toHaveProperty("error");
    });

    it("ofrecer la IA está apagado de fábrica y conserva los límites puestos a mano", async () => {
        expect((await estadoReparto()).publica).toEqual({ activo: false, solicitudesDia: 200 });
        const archivo = join(casa, ".starseed/servidor-ia-publico.json");
        writeFileSync(archivo, '{"maxTokens":64}');
        await cumplirOrden({ accion: "ofrecer", encender: true, solicitudesDia: 50 });
        expect((await estadoReparto()).publica).toEqual({ activo: true, solicitudesDia: 50 });
        expect(JSON.parse(readFileSync(archivo, "utf8"))).toEqual({ maxTokens: 64, activo: true, solicitudesDia: 50 });
    });

    it("no toca un proceso ajeno que heredó el pid, y cuenta por qué se cerró el reparto", async () => {
        writeFileSync(join(casa, ".starseed/reparto-ia.json"), JSON.stringify({ pid: process.pid, modelo: "qwen.gguf", ayudantes: [], desde: "" }));
        writeFileSync(join(casa, ".starseed/reparto-ia.log"), "repartir: no cabe: faltan 3 GB.\n");
        expect(await estadoReparto()).toMatchObject({ reparto: null, aviso: "no cabe: faltan 3 GB." });
        const matar = vi.spyOn(process, "kill");
        await cumplirOrden({ accion: "apagar" });
        expect(matar).not.toHaveBeenCalled();
        matar.mockRestore();
    });
});
