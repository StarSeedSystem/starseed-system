/** BAN1222F · una orden de la malla la ejecuta una sola página: la primera que la toma. */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { POST } from "../route";
import { marcoDeLaPagina, tomarOrden } from "@/lib/banco-llamadas/app";

let base: string;
const peticion = (cuerpo: unknown) =>
    new Request("http://127.0.0.1:47610/api/banco-llamadas", { method: "POST", headers: { host: "127.0.0.1:47610" }, body: JSON.stringify(cuerpo) });

beforeEach(async () => {
    base = await fs.mkdtemp(path.join(os.tmpdir(), "ban1222f-"));
    process.env.STARSEED_PRODUCCION_DIR = base;
    process.env.STARSEED_BANCO_SIN_SO = "1";
    await fs.mkdir(path.join(base, "banco-llamadas"));
});
afterEach(async () => {
    delete process.env.STARSEED_PRODUCCION_DIR;
    delete process.env.STARSEED_BANCO_SIN_SO;
    await fs.rm(base, { recursive: true, force: true });
});

describe("POST tomar-orden (BAN1222F)", () => {
    it("la primera toma gana; la segunda, aunque llegue a la vez, recibe ya-tomada", async () => {
        const [a, b] = await Promise.all([POST(peticion({ tipo: "tomar-orden", id: "LAB-G-x-0", marco: "top" })), POST(peticion({ tipo: "tomar-orden", id: "LAB-G-x-0", marco: "marco" }))]);
        const js = [await a.json(), await b.json()];
        expect(js.filter((j) => j.ok === true).length).toBe(1);
        expect(js.filter((j) => j.motivo === "ya-tomada").length).toBe(1);
        const t = JSON.parse(await fs.readFile(path.join(base, "banco-llamadas", "LAB-G-x-0.tomada"), "utf8"));
        expect(["top", "marco"]).toContain(t.marco);
    });
    it("rechaza id con barra, marco desconocido o campos de más", async () => {
        expect((await POST(peticion({ tipo: "tomar-orden", id: "../x", marco: "top" }))).status).toBe(400);
        expect((await POST(peticion({ tipo: "tomar-orden", id: "x", marco: "otro" }))).status).toBe(400);
        expect((await POST(peticion({ tipo: "tomar-orden", id: "x", marco: "top", extra: 1 }))).status).toBe(400);
    });
});

describe("tomarOrden en la app (BAN1222F)", () => {
    it("PSP0101A: una ventana del navegador no toma la orden ni la pide", async () => {
        let pedidas = 0;
        const f = (async () => { pedidas++; return new Response(JSON.stringify({ ok: true })); }) as unknown as typeof fetch;
        expect(await tomarOrden("a", f, "top", false)).toBe(false);
        expect(await tomarOrden("a", f)).toBe(false);
        expect(pedidas).toBe(0);
    });
    const resp = (status: number, cuerpo: unknown) => (async () => new Response(JSON.stringify(cuerpo), { status })) as unknown as typeof fetch;
    it("ejecuta solo si el servidor dice ok; ya-tomada o error de red, no", async () => {
        expect(await tomarOrden("a", resp(200, { ok: true }), "top", true)).toBe(true);
        expect(await tomarOrden("a", resp(200, { ok: false, motivo: "ya-tomada" }), "top", true)).toBe(false);
        expect(await tomarOrden("a", (async () => { throw new Error("red"); }) as unknown as typeof fetch, "top", true)).toBe(false);
    });
    it("un servidor viejo sin la toma (400) deja seguir como antes", async () => {
        expect(await tomarOrden("a", resp(400, { ok: false }), "top", true)).toBe(true);
    });
    it("marcoDeLaPagina distingue la ventana de arriba de una copia en un marco", () => {
        const w = {} as { top?: unknown; self?: unknown };
        w.top = w;
        w.self = w;
        expect(marcoDeLaPagina(w)).toBe("top");
        expect(marcoDeLaPagina({ top: {}, self: {} })).toBe("marco");
    });
});
