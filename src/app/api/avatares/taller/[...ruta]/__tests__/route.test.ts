// @vitest-environment node
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const guardian = vi.hoisted(() => vi.fn<() => Promise<Response | null>>());
vi.mock("@/lib/mando/guardian", () => ({ guardianMando: guardian }));
import { GET, POST } from "../route";

const TOKEN = "k".repeat(40), ID = "b".repeat(32);
const ctx = (...ruta: string[]) => ({ params: Promise.resolve({ ruta }) });
const pedir = (init?: RequestInit) => new Request("http://localhost:9002/api/avatares/taller/x", init);
let carpeta = "";
const red = vi.fn<typeof fetch>();

beforeEach(() => {
  carpeta = mkdtempSync(path.join(os.tmpdir(), "taller-"));
  writeFileSync(path.join(carpeta, "env"), `TALLER3D_TOKEN=${TOKEN}\n`);
  vi.stubEnv("TALLER3D_RAIZ", carpeta); vi.stubEnv("TALLER3D_ENV", ""); vi.stubEnv("TALLER3D_PUERTO", "");
  vi.stubGlobal("fetch", red);
  red.mockReset(); guardian.mockReset().mockResolvedValue(null);
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); rmSync(carpeta, { recursive: true, force: true }); });

describe("/api/avatares/taller", () => {
  it("pone el token al hablar con 127.0.0.1 y no lo devuelve, ni la carpeta del usuario", async () => {
    red.mockResolvedValue(Response.json({ motivo: `no está en ${os.homedir()}/UniRig` }));
    const r = await GET(pedir(), ctx("capacidades")), texto = await r.text();
    expect(red.mock.calls[0][0]).toBe("http://127.0.0.1:8797/capacidades");
    expect((red.mock.calls[0][1]?.headers as Record<string, string>).Authorization).toBe(`Bearer ${TOKEN}`);
    expect(texto).toContain("~/UniRig");
    expect(texto).not.toContain(TOKEN);
  });
  it("la puerta manda, y solo pasan las rutas del cliente", async () => {
    for (const ruta of [["salud"], ["trabajos", ".."], ["trabajos", ID, "otra"]]) expect((await GET(pedir(), ctx(...ruta))).status).toBe(404);
    guardian.mockResolvedValue(new Response(null, { status: 404 }));
    const r = await GET(pedir(), ctx("capacidades"));
    expect(r.status).toBe(404);
    expect(((await r.json()) as { motivo: string }).motivo).toMatch(/tu propio equipo/);
    expect(red).not.toHaveBeenCalled();
  });
  it("encargar exige JSON (otra web no puede hacerlo a escondidas)", async () => {
    expect((await POST(pedir({ method: "POST", body: "{}", headers: { "Content-Type": "text/plain" } }), ctx("trabajos"))).status).toBe(415);
    expect(red).not.toHaveBeenCalled();
    red.mockResolvedValue(Response.json({ id: ID }, { status: 202 }));
    expect((await POST(pedir({ method: "POST", body: "{}", headers: { "Content-Type": "application/json" } }), ctx("trabajos"))).status).toBe(202);
  });
  it("sin token o con el taller parado lo dice con palabras", async () => {
    red.mockRejectedValue(new TypeError("fetch failed"));
    expect(((await (await GET(pedir(), ctx("capacidades"))).json()) as { motivo: string }).motivo).toMatch(/está parado/);
    rmSync(path.join(carpeta, "env"));
    expect(((await (await GET(pedir(), ctx("capacidades"))).json()) as { motivo: string }).motivo).toMatch(/no está instalado/);
  });
});
