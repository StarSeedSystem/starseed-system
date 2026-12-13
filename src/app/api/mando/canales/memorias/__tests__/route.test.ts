import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/mando/guardian", () => ({ guardianMando: async () => null }));

let raiz = "";
beforeAll(() => {
    raiz = mkdtempSync(path.join(tmpdir(), "mem-ruta-"));
    process.env.STARSEED_ROOT = raiz;
});
afterAll(() => rmSync(raiz, { recursive: true, force: true }));

const post = (cuerpo: unknown) =>
    new Request("http://localhost/api/mando/canales/memorias", { method: "POST", body: typeof cuerpo === "string" ? cuerpo : JSON.stringify(cuerpo) });

describe("POST /api/mando/canales/memorias", () => {
    it("valida, guarda y quita", async () => {
        const { POST, GET } = await import("../route");
        expect((await POST(post("no json"))).status).toBe(400);
        expect((await POST(post({ canal: "x", id: "trabajo:a", nivel: 1 }))).status).toBe(400);
        expect((await POST(post({ canal: "general", id: "trabajo:a", nivel: 9 }))).status).toBe(400);
        const ok = await POST(post({ canal: "general", id: "trabajo:memory/a.md", nivel: 2 }));
        expect(ok.status).toBe(200);
        const f = path.join(raiz, "starseed_memory_root/mando/canales/prioridades.json");
        expect(JSON.parse(readFileSync(f, "utf8")).general["trabajo:memory/a.md"]).toBe(2);
        await POST(post({ canal: "general", id: "trabajo:memory/a.md", nivel: null }));
        expect(JSON.parse(readFileSync(f, "utf8")).general).toEqual({});
        expect((await GET(new Request("http://localhost/x?canal=zzz"))).status).toBe(400);
        const g = await GET(new Request("http://localhost/x?canal=general"));
        expect(g.status).toBe(200);
        expect((await g.json()).niveles).toHaveLength(5);
    });
});
