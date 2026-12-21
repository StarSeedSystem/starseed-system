/** LAB1220G · la app deja a la Mac el resumen de fallos de la matriz de pruebas (solo fallos, sin datos personales). */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { POST } from "../route";

let base: string;
const peticion = (cuerpo: unknown, cab: Record<string, string> = {}) =>
    new Request("http://127.0.0.1:47610/api/banco-llamadas", { method: "POST", headers: { host: "127.0.0.1:47610", ...cab }, body: JSON.stringify(cuerpo) });
const fallo = { origen: "62d50afc", destino: "2f497ab2", carril: "ble-gatt", relevo: null, carga: "mensaje", estado: "fallo", motivo: "carril-no-disponible" };
const resumen = { v: 1, version: "2026.12.13", t: 1, total: 4, fallos: [fallo] };

beforeEach(async () => {
    base = await fs.mkdtemp(path.join(os.tmpdir(), "lab1220g-"));
    process.env.STARSEED_PRODUCCION_DIR = base;
    process.env.STARSEED_BANCO_SIN_SO = "1";
    await fs.mkdir(path.join(base, "banco-llamadas"));
});
afterEach(async () => {
    delete process.env.STARSEED_PRODUCCION_DIR;
    delete process.env.STARSEED_BANCO_SIN_SO;
    await fs.rm(base, { recursive: true, force: true });
});

describe("POST /api/banco-llamadas tipo resumen-fallos (LAB1220G)", () => {
    it("escribe fallos-matriz.json atómicamente con lo validado", async () => {
        const r = await POST(peticion({ tipo: "resumen-fallos", resumen }));
        expect(r.status).toBe(200);
        const d = path.join(base, "banco-llamadas");
        expect((await fs.readdir(d)).filter((f) => f.includes("tmp"))).toEqual([]);
        const j = JSON.parse(await fs.readFile(path.join(d, "fallos-matriz.json"), "utf8"));
        expect(j).toMatchObject({ v: 1, version: "2026.12.13", total: 4, fallos: [fallo] });
    });
    it("rechaza un id largo (posible dato personal), un campo de más o un estado verde", async () => {
        expect((await POST(peticion({ tipo: "resumen-fallos", resumen: { ...resumen, fallos: [{ ...fallo, origen: "62d50afc-0000-4000-8000-000000000001" }] } }))).status).toBe(400);
        expect((await POST(peticion({ tipo: "resumen-fallos", resumen: { ...resumen, fallos: [{ ...fallo, nombre: "MaggaBook" }] } }))).status).toBe(400);
        expect((await POST(peticion({ tipo: "resumen-fallos", resumen: { ...resumen, fallos: [{ ...fallo, estado: "ok" }] } }))).status).toBe(400);
        expect((await POST(peticion({ tipo: "resumen-fallos", resumen: { ...resumen, extra: 1 } }))).status).toBe(400);
        await expect(fs.stat(path.join(base, "banco-llamadas", "fallos-matriz.json"))).rejects.toThrow();
    });
    it("sin carpeta del banco no escribe nada", async () => {
        await fs.rm(path.join(base, "banco-llamadas"), { recursive: true });
        expect((await POST(peticion({ tipo: "resumen-fallos", resumen }))).status).toBe(404);
    });
});
