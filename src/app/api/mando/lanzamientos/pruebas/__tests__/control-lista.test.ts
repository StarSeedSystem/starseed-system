// @vitest-environment node
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// CB1212 · la aprobación del dueño de las compilaciones de prueba. Siempre contra una carpeta temporal.
let local = true;
vi.mock("@/lib/mando/guardian", () => ({ guardianMando: async () => null }));
vi.mock("@/lib/seguridad/misma-maquina", () => ({ esPeticionDeEstaMaquina: () => local }));

import { POST } from "../control/route";

let dir = "";
const antes = process.env.STARSEED_PRODUCCION_DIR;

function post(cuerpo: unknown, cabeceras: Record<string, string> = { "sec-fetch-site": "same-origin" }) {
    return POST(new Request("http://localhost:9002/api/mando/lanzamientos/pruebas/control", { method: "POST", headers: { "content-type": "application/json", ...cabeceras }, body: JSON.stringify(cuerpo) }));
}
async function directorVivo() {
    await writeFile(path.join(dir, "pruebas-director-estado.json"), JSON.stringify({ formato: 1, t: new Date().toISOString(), cada_s: 60, pid_ok: true, en_curso: null, esperando: null, ultimas: [], peticiones: [], avisos: [] }));
}
const escritas = async () => (await readdir(path.join(dir, "pruebas-peticiones")).catch(() => [] as string[])).filter((f) => f.endsWith(".json"));
const leer = async (f: string) => JSON.parse(await readFile(path.join(dir, "pruebas-peticiones", f), "utf8"));

beforeEach(async () => {
    local = true;
    dir = await mkdtemp(path.join(os.tmpdir(), "cb1212-"));
    process.env.STARSEED_PRODUCCION_DIR = dir;
});
afterEach(async () => {
    if (antes === undefined) delete process.env.STARSEED_PRODUCCION_DIR;
    else process.env.STARSEED_PRODUCCION_DIR = antes;
    await rm(dir, { recursive: true, force: true });
});

describe("POST /pruebas/control · lista de compilaciones (CB1212)", () => {
    it("el botón del dueño: «compilar» sale marcada como aprobada por él", async () => {
        await directorVivo();
        const r = await post({ accion: "compilar", sha: "a".repeat(40), nota: "La bienvenida ya no tapa los avisos." });
        expect(r.status).toBe(200);
        const [f] = await escritas();
        expect(await leer(f)).toMatchObject({ formato: 1, accion: "compilar", quien: "alex", sha: "a".repeat(40), aprobada_por_dueno: true, origen: "metagenesis" });
    });
    it("las demás acciones viejas no llevan la marca", async () => {
        await directorVivo();
        expect((await post({ accion: "cancelar", numero: 39 })).status).toBe(200);
        const [f] = await escritas();
        expect(await leer(f)).not.toHaveProperty("aprobada_por_dueno");
    });
    it("aprobar y rechazar la lista: orden del dueño con el grupo", async () => {
        await directorVivo();
        const r = await post({ accion: "aprobar-compilacion", grupo: "grupo-1794450000" });
        expect(r.status).toBe(200);
        expect((await r.json()).accion).toBe("aprobar-compilacion");
        const [f] = await escritas();
        expect(await leer(f)).toMatchObject({ formato: 1, accion: "aprobar-compilacion", quien: "alex", grupo: "grupo-1794450000", aprobada_por_dueno: true });
        expect((await post({ accion: "rechazar-compilacion" })).status).toBe(200);
        expect(await escritas()).toHaveLength(2);
    });
    it("un grupo mal escrito: 400 y nada escrito", async () => {
        await directorVivo();
        expect((await post({ accion: "aprobar-compilacion", grupo: "../x" })).status).toBe(400);
        expect((await post({ accion: "aprobar-compilacion", grupo: 7 })).status).toBe(400);
        expect(await escritas()).toEqual([]);
    });
    it("solo desde la propia página y esta máquina (403), y con el director vivo (409)", async () => {
        await directorVivo();
        expect((await post({ accion: "aprobar-compilacion" }, {})).status).toBe(403);
        local = false;
        expect((await post({ accion: "aprobar-compilacion" })).status).toBe(403);
        local = true;
        await rm(path.join(dir, "pruebas-director-estado.json"));
        expect((await post({ accion: "aprobar-compilacion" })).status).toBe(409);
        expect(await escritas()).toEqual([]);
    });
    it("dos pulsaciones seguidas de aprobar no escriben dos órdenes", async () => {
        await directorVivo();
        expect((await post({ accion: "aprobar-compilacion" })).status).toBe(200);
        expect((await post({ accion: "aprobar-compilacion" })).status).toBe(409);
        expect(await escritas()).toHaveLength(1);
    });
});
