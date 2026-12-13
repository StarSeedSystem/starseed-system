import { createHash } from "node:crypto";
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { crearPropuesta, encargarPropuesta } from "@/lib/canales/propuesta-cambio-servidor";
import { validarCola } from "@/lib/mando/colas";

const sha = (t: string) => createHash("sha256").update(t, "utf8").digest("hex");
const ORIGINAL = "# Estado\nuno\ndos\n";
let raiz = "";
let memoria = "";
let olas = "";
let guardadas: string[] = [];

function deps(extra: Record<string, unknown> = {}) {
    return {
        raizRepo: raiz, raizMemoria: memoria, ahora: () => new Date("2026-12-12T10:00:00Z"), azar: () => "abc123",
        validarCola,
        guardarCola: async (nombre: string, tareas: unknown[], sobrescribir: boolean) => {
            const archivo = `cola-${nombre}.json`;
            const ruta = path.join(olas, archivo);
            const existe = await readFile(ruta).then(() => true, () => false);
            if (existe && !sobrescribir) return { ok: false, archivo, error: "Ya existe una cola con ese nombre." };
            await writeFile(ruta, JSON.stringify(tareas, null, 2));
            guardadas.push(archivo);
            return { ok: true, archivo };
        },
        ...extra,
    };
}

async function proponer(): Promise<string> {
    const r = await crearPropuesta({
        canal: "principal", raizId: "memorias", ruta: "memory/state.md", baseSha256: sha(ORIGINAL), nuevo: "# Estado\nuno\ntres\n", nota: "cambia dos por tres",
    }, deps());
    return String(r.cuerpo.id);
}

beforeEach(async () => {
    raiz = await mkdtemp(path.join(os.tmpdir(), "enc-repo-"));
    memoria = await mkdtemp(path.join(os.tmpdir(), "enc-mem-"));
    olas = await mkdtemp(path.join(os.tmpdir(), "enc-olas-"));
    guardadas = [];
    await mkdir(path.join(raiz, "memory"), { recursive: true });
    await writeFile(path.join(raiz, "memory/state.md"), ORIGINAL);
});
afterEach(async () => {
    for (const d of [raiz, memoria, olas]) await rm(d, { recursive: true, force: true });
});

describe("encargarPropuesta", () => {
    it("crea una cola válida con una tarea y anota la propuesta", async () => {
        const id = await proponer();
        const r = await encargarPropuesta(id, deps());
        expect(r.status).toBe(200);
        expect(r.cuerpo).toMatchObject({ ok: true, yaEncargada: false, cola: "propuesta-canal-abc123", tarea: "PRCabc123" });
        expect(await readdir(olas)).toEqual(["cola-propuesta-canal-abc123.json"]);
        const cola = JSON.parse(await readFile(path.join(olas, "cola-propuesta-canal-abc123.json"), "utf8"));
        expect(cola).toHaveLength(1);
        expect(validarCola("propuesta-canal-abc123", cola).errores).toEqual([]);
        expect(cola[0].archivos).toEqual(["memory/state.md"]);
        const p = JSON.parse(await readFile(path.join(memoria, `mando/canales/propuestas/${id}.json`), "utf8"));
        expect(p.encargada).toEqual({ cola: "propuesta-canal-abc123", tarea: "PRCabc123", t: "2026-12-12T10:00:00.000Z" });
        // nunca toca el archivo ni deja temporales
        expect(await readFile(path.join(raiz, "memory/state.md"), "utf8")).toBe(ORIGINAL);
        expect(await readdir(path.join(memoria, "mando/canales/propuestas"))).toEqual([`${id}.json`]);
    });
    it("es idempotente: no encarga dos veces", async () => {
        const id = await proponer();
        await encargarPropuesta(id, deps());
        const r2 = await encargarPropuesta(id, deps());
        expect(r2.status).toBe(200);
        expect(r2.cuerpo).toMatchObject({ ok: true, yaEncargada: true, cola: "propuesta-canal-abc123", tarea: "PRCabc123" });
        expect(guardadas).toHaveLength(1);
    });
    it("propuesta inexistente o id no válido", async () => {
        expect((await encargarPropuesta("PR-20261212100000-zzzzzz", deps())).status).toBe(404);
        expect((await encargarPropuesta("../../etc/passwd", deps())).status).toBe(400);
        expect((await encargarPropuesta(undefined, deps())).status).toBe(400);
        expect(await readdir(olas)).toEqual([]);
    });
    it("si la ruta de la propuesta no es encargable, 422 y no crea cola", async () => {
        const id = await proponer();
        const f = path.join(memoria, `mando/canales/propuestas/${id}.json`);
        const p = JSON.parse(await readFile(f, "utf8"));
        await writeFile(f, JSON.stringify({ ...p, ruta: ".github/workflows/ci.yml" }));
        const r = await encargarPropuesta(id, deps());
        expect(r.status).toBe(422);
        expect(await readdir(olas)).toEqual([]);
    });
    it("si ya existe una cola con ese nombre, 409 y la propuesta no queda marcada", async () => {
        const id = await proponer();
        await writeFile(path.join(olas, "cola-propuesta-canal-abc123.json"), "[]");
        const r = await encargarPropuesta(id, deps());
        expect(r.status).toBe(409);
        const p = JSON.parse(await readFile(path.join(memoria, `mando/canales/propuestas/${id}.json`), "utf8"));
        expect(p.encargada).toBeUndefined();
    });
});
