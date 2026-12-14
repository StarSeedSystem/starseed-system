import { createHash } from "node:crypto";
import { mkdtemp, mkdir, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { crearPropuesta, listarPropuestas } from "@/lib/canales/propuesta-cambio-servidor";

const sha = (t: string) => createHash("sha256").update(t, "utf8").digest("hex");
let raiz = "";
let memoria = "";
const ORIGINAL = "# Estado\nuno\ndos\n";

function deps() {
    return { raizRepo: raiz, raizMemoria: memoria, ahora: () => new Date("2026-12-12T10:00:00Z"), azar: () => "abc123" };
}
const base = (extra: Record<string, unknown> = {}) => ({
    canal: "principal", raizId: "memorias", ruta: "memory/state.md", baseSha256: sha(ORIGINAL), nuevo: "# Estado\nuno\ntres\n", nota: "cambia dos por tres", ...extra,
});

beforeEach(async () => {
    raiz = await mkdtemp(path.join(os.tmpdir(), "prop-repo-"));
    memoria = await mkdtemp(path.join(os.tmpdir(), "prop-mem-"));
    await mkdir(path.join(raiz, "memory"), { recursive: true });
    await writeFile(path.join(raiz, "memory/state.md"), ORIGINAL);
    await writeFile(path.join(raiz, "memory/.env"), "SECRETO=1");
    await mkdir(path.join(raiz, "architecture"), { recursive: true });
});
afterEach(async () => {
    await rm(raiz, { recursive: true, force: true });
    await rm(memoria, { recursive: true, force: true });
});

describe("crearPropuesta", () => {
    it("guarda la propuesta, devuelve el texto del canal y NUNCA escribe el archivo", async () => {
        const antes = await stat(path.join(raiz, "memory/state.md"));
        const r = await crearPropuesta(base(), deps());
        expect(r.status).toBe(200);
        expect(r.cuerpo.id).toBe("PR-20261212100000-abc123");
        expect(r.cuerpo.texto).toBe("Aplica la propuesta `PR-20261212100000-abc123` a `memory/state.md`: cambia dos por tres. (2 líneas cambiadas; el diff está en mando/canales/propuestas/PR-20261212100000-abc123.json)");
        expect(await readFile(path.join(raiz, "memory/state.md"), "utf8")).toBe(ORIGINAL);
        expect((await stat(path.join(raiz, "memory/state.md"))).mtimeMs).toBe(antes.mtimeMs);
        const guardada = JSON.parse(await readFile(path.join(memoria, "mando/canales/propuestas/PR-20261212100000-abc123.json"), "utf8"));
        expect(guardada).toMatchObject({ canal: "principal", ruta: "memory/state.md", base_sha256: sha(ORIGINAL), estado: "propuesta", nota: "cambia dos por tres" });
        expect(guardada.diff_unificado).toContain("-dos\n+tres");
        expect(guardada.nuevo).toBe("# Estado\nuno\ntres\n");
        // nada más en el repo ni archivos temporales sueltos
        expect(await readdir(path.join(raiz, "memory"))).toEqual([".env", "state.md"]);
        expect(await readdir(path.join(memoria, "mando/canales/propuestas"))).toEqual(["PR-20261212100000-abc123.json"]);
    });
    it("niega rutas prohibidas, fuera de las carpetas del canal y con «..»", async () => {
        for (const ruta of ["memory/.env", "../etc/passwd", "memory/../.git/config", "scripts/puente/x.py", "/etc/hosts"]) {
            const r = await crearPropuesta(base({ ruta }), deps());
            expect(r.status, ruta).toBe(403);
        }
    });
    it("si el archivo cambió, 409 «el archivo cambió»", async () => {
        const r = await crearPropuesta(base({ baseSha256: sha("otro") }), deps());
        expect(r.status).toBe(409);
        expect(String(r.cuerpo.error)).toMatch(/el archivo cambió/i);
        expect(await readdir(memoria)).toEqual([]);
    });
    it("tope de 200 KB en lo nuevo y en el original", async () => {
        const grande = "x".repeat(200 * 1024 + 1);
        expect((await crearPropuesta(base({ nuevo: grande }), deps())).status).toBe(413);
        await writeFile(path.join(raiz, "memory/enorme.md"), grande);
        expect((await crearPropuesta(base({ ruta: "memory/enorme.md", nuevo: "y" }), deps())).status).toBe(413);
    });
    it("la capa de la Biblioteca responde «se edita en la Biblioteca» con su enlace", async () => {
        const r = await crearPropuesta({ canal: "audiovisual", raizId: "entregas", ruta: "produccion-starseed/a.md", baseSha256: sha("x"), nuevo: "y", nota: "" }, deps());
        expect(r.status).toBe(409);
        expect(r.cuerpo.error).toBe("Este archivo se edita en la Biblioteca.");
        expect(r.cuerpo.enlace).toBe("/library?area=biblioteca&capa=produccion-starseed");
    });
    it("valida cuerpo, sin cambios, binarios y notas largas", async () => {
        expect((await crearPropuesta(null, deps())).status).toBe(400);
        expect((await crearPropuesta(base({ canal: "nada" }), deps())).status).toBe(400);
        expect((await crearPropuesta(base({ baseSha256: "zz" }), deps())).status).toBe(400);
        expect((await crearPropuesta(base({ nuevo: ORIGINAL }), deps())).status).toBe(400);
        expect((await crearPropuesta(base({ nota: "n".repeat(501) }), deps())).status).toBe(400);
        await writeFile(path.join(raiz, "memory/dato.txt"), Buffer.from([65, 0, 66]));
        expect((await crearPropuesta(base({ ruta: "memory/dato.txt", baseSha256: sha("A\0B") }), deps())).status).toBe(400);
        expect((await crearPropuesta(base({ ruta: "memory/no-existe.md" }), deps())).status).toBe(404);
        expect((await crearPropuesta(base({ ruta: "memory" }), deps())).status).toBe(403);
    });
});

describe("listarPropuestas", () => {
    it("lista las de ese archivo, nuevas primero, sin el contenido", async () => {
        await crearPropuesta(base(), deps());
        await crearPropuesta(base({ nota: "otra" }), { ...deps(), ahora: () => new Date("2026-12-12T11:00:00Z"), azar: () => "zzz999" });
        await writeFile(path.join(raiz, "memory/otro.md"), "q");
        await crearPropuesta(base({ ruta: "memory/otro.md", baseSha256: sha("q"), nuevo: "r" }), { ...deps(), azar: () => "qqq111" });
        const r = await listarPropuestas("principal", "memory/state.md", deps());
        const ps = r.cuerpo.propuestas as Array<Record<string, unknown>>;
        expect(ps.map((p) => p.nota)).toEqual(["otra", "cambia dos por tres"]);
        expect(ps[0]).toMatchObject({ estado: "propuesta", lineas: 2 });
        expect(JSON.stringify(ps)).not.toContain("tres\\n");
        expect((await listarPropuestas("principal", "memory/.env", deps())).status).toBe(403);
        expect((await listarPropuestas("principal", "memory/state.md", { raizRepo: raiz, raizMemoria: path.join(memoria, "vacia") })).cuerpo.propuestas).toEqual([]);
    });
});
