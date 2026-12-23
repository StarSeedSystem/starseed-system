// @vitest-environment node
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// POT1223G · contra el revisor de verdad (python3), con la carpeta personal en una temporal.
vi.mock("@/lib/mando/guardian", () => ({ guardianMando: async () => null }));

import { GET, POST } from "@/app/api/mando/almacenamiento/aprobar/route";
import { nombreClaro, sinRutas } from "../almacen-aprobar";

const URL_RUTA = "http://localhost:9002/api/mando/almacenamiento/aprobar";
const PROPIA = { host: "localhost:9002", "sec-fetch-site": "same-origin" };
const idDe = (ruta: string) => createHash("sha1").update(ruta).digest("hex").slice(0, 12);
const post = (cuerpo: unknown, headers: Record<string, string> = PROPIA) =>
    POST(new Request(URL_RUTA, { method: "POST", headers, body: JSON.stringify(cuerpo) }));

let casa = "";
let cache = "";
let zip = "";
const aprobadas = () => path.join(casa, ".starseed", "almacen-aprobadas.json");
const leerAprobadas = async () => JSON.parse(await readFile(aprobadas(), "utf8"));
async function proponer(candidatos: object[], generado = Date.now() / 1000) {
    await writeFile(path.join(casa, ".starseed", "almacen-propuesta.json"), JSON.stringify({ generado_en: generado, libre_gb: 9, candidatos }));
}
const limpieza = (ruta = cache) => ({ id: idDe(ruta), ruta, gb: 1.5, porque: "Caché regenerable", regenerable: true, otra_copia: false, accion: "borrar" });
const traslado = () => ({
    id: idDe(zip), ruta: zip, gb: 2, porque: "descarga vieja", regenerable: false, otra_copia: "usb",
    accion: "trasladar:usb", destino: "USB Prueba", destino_ruta: path.join(casa, "sin-montar"),
});

beforeEach(async () => {
    casa = await mkdtemp(path.join(os.tmpdir(), "pot1223g-"));
    vi.stubEnv("HOME", casa);
    vi.stubEnv("STARSEED_ROOT", process.cwd());
    cache = path.join(casa, "Library", "Caches", "go-build");
    zip = path.join(casa, "Downloads", "viejo.zip");
    for (const d of [cache, path.dirname(zip), path.join(casa, ".starseed")]) await mkdir(d, { recursive: true });
    await writeFile(path.join(cache, "a"), "a");
    await writeFile(zip, "zip");
    await proponer([limpieza(), traslado()]);
});
afterEach(async () => {
    vi.unstubAllEnvs();
    await rm(casa, { recursive: true, force: true });
});

describe("aprobar almacenamiento", () => {
    it("GET enseña la propuesta sin rutas del disco", async () => {
        const texto = await (await GET(new Request(URL_RUTA))).text();
        expect(texto).not.toContain(casa);
        expect(JSON.parse(texto)).toMatchObject({
            vigente: true,
            candidatos: [
                { nombre: "go-build", gb: 1.5, motivo: "Caché regenerable", destino: null, confirmacion: "BORRAR" },
                { nombre: "viejo.zip", gb: 2, destino: "USB Prueba", confirmacion: "TRASLADAR" },
            ],
        });
    });
    it("borra lo aprobado, retira ese sí y conserva los escritos a mano", async () => {
        const ajena = { id: "ffffffffffff", aprobado_por: "alex" };
        await writeFile(aprobadas(), JSON.stringify({ aprobaciones: [ajena] }));
        const r = await post({ id: idDe(cache), confirmacion: "BORRAR" });
        expect([r.status, await r.json()]).toMatchObject([200, { ok: true, detalle: "borrado" }]);
        expect(existsSync(cache)).toBe(false);
        expect(await leerAprobadas()).toEqual({ aprobaciones: [ajena] });
        expect((await post({ id: idDe(cache), confirmacion: "BORRAR" })).status).toBe(404);
    });
    it("un traslado que falla no toca el original, lo dice sin rutas y también retira el sí", async () => {
        const r = await post({ id: idDe(zip), confirmacion: "TRASLADAR" });
        expect([r.status, await r.json()]).toMatchObject([409, { ok: false, detalle: "la USB no está conectada" }]);
        expect(existsSync(zip)).toBe(true);
        expect(await leerAprobadas()).toEqual([]);
    });
    it("solo una a la vez", async () => {
        const estados = (await Promise.all([1, 2].map(() => post({ id: idDe(cache), confirmacion: "BORRAR" })))).map((r) => r.status);
        expect(estados.sort()).toEqual([200, 409]);
    });
    it("rechaza otra página, otra máquina, otra palabra, una ruta, un id ajeno y una propuesta vieja", async () => {
        const bien = { id: idDe(cache), confirmacion: "BORRAR" };
        expect((await post(bien, { host: "localhost:9002" })).status).toBe(403);
        expect((await post(bien, { ...PROPIA, "sec-fetch-site": "cross-site" })).status).toBe(403);
        expect((await post(bien, { ...PROPIA, "cf-ray": "x" })).status).toBe(403);
        expect((await post({ ...bien, confirmacion: "TRASLADAR" })).status).toBe(400);
        expect((await post({ id: bien.id })).status).toBe(400);
        expect((await post({ id: cache, ruta: cache, confirmacion: "BORRAR" })).status).toBe(400);
        expect((await post({ ...bien, id: "000000000000" })).status).toBe(404);
        await proponer([limpieza()], Date.now() / 1000 - 3 * 86400);
        expect((await post(bien)).status).toBe(409);
        expect(existsSync(cache)).toBe(true);
        expect(existsSync(aprobadas())).toBe(false);
    });
    it("con las aprobaciones ilegibles no pisa el archivo ni ejecuta", async () => {
        await writeFile(aprobadas(), "{roto");
        expect((await post({ id: idDe(cache), confirmacion: "BORRAR" })).status).toBe(500);
        expect(await readFile(aprobadas(), "utf8")).toBe("{roto");
        expect(existsSync(cache)).toBe(true);
    });
    it("textos: nombre claro y detalle sin rutas", () => {
        expect(nombreClaro("/x/logs/")).toBe("logs");
        expect(sinRutas("movido a /Volumes/X/desde-mac/z")).toBe("movido");
        expect(nombreClaro("/u/x/sessions/2026/09")).toBe("x/sessions/2026/09");
        expect(sinRutas("movido a la Maggabox: ~/a b/c (se quedan en la Mac 2 con pinta de clave)")).toBe("movido a la Maggabox (se quedan en la Mac 2 con pinta de clave)");
        expect(sinRutas("error: [Errno 28] sin sitio: '/x/y z'")).toBe("error: [Errno 28] sin sitio");
    });
});
