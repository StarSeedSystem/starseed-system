// @vitest-environment node
/** Revisión mensual de la USB (USV0101A): quién decide y qué se anota. */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

let casa = "";
const rpc = vi.fn();
vi.mock("@/lib/mando/guardian", () => ({ guardianMando: async () => null }));
vi.mock("@supabase/supabase-js", () => ({ createClient: () => ({ rpc }) }));
vi.mock("@/utils/supabase/server", () => ({ createClient: async () => ({ rpc }) }));

import { GET, POST } from "@/app/api/mando/usb-viva/route";

const TOKEN = "t".repeat(24);
const decisiones = () => JSON.parse(readFileSync(path.join(casa, ".starseed/usb-viva/sobras-decisiones.json"), "utf8")) as Record<string, { decision: string }>;
const pedir = (cuerpo: unknown, cabeceras: Record<string, string>, host = "localhost:9002") =>
    POST(new Request(`http://${host}/api/mando/usb-viva`, { method: "POST", body: JSON.stringify(cuerpo), headers: { host, ...cabeceras } }));

beforeEach(() => {
    casa = mkdtempSync(path.join(os.tmpdir(), "sobras-"));
    vi.spyOn(os, "homedir").mockReturnValue(casa);
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://x.invalid");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon");
    rpc.mockReset().mockResolvedValue({ data: false, error: null });
    mkdirSync(path.join(casa, ".starseed/usb-viva"), { recursive: true });
    writeFileSync(path.join(casa, ".starseed/usb-viva/sobras.json"), JSON.stringify({
        t: 100, sin_mirar: ["Google Drive"], grupos: [{ id: "g1", carpeta: "viva/4-Otros", motivo: "m", otra_copia: false, bytes: 5, n: 1, archivos: [{ v: "viva", rel: "4-Otros/a", bytes: 5, m: 1 }] }],
    }));
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); rmSync(casa, { recursive: true, force: true }); });

describe("lo que sobra en la USB", () => {
    it("enseña la lista", async () => {
        const r = await (await GET(new Request("http://localhost:9002/api/mando/usb-viva?accion=sobras"))).json();
        expect(r).toMatchObject({ revisadaMs: 100_000, sinMirar: ["Google Drive"], grupos: [{ id: "g1", archivos: [{ ruta: "viva/4-Otros/a", bytes: 5 }], decision: null }] });
    });

    it("la página de esta Mac decide y puede arrepentirse; un proceso suelto no", async () => {
        expect((await pedir({ id: "g1", decision: "borrar" }, {})).status).toBe(403);
        expect((await (await pedir({ id: "g1", decision: "borrar" }, { "sec-fetch-site": "same-origin" })).json()).grupos[0].decision).toBe("borrar");
        expect(decisiones().g1.decision).toBe("borrar");
        await pedir({ id: "g1", decision: "nada" }, { "sec-fetch-site": "same-origin" });
        expect(decisiones()).toEqual({});
    });

    it("desde fuera solo decide un dueño", async () => {
        const fuera = { authorization: `Bearer ${TOKEN}` };
        expect((await pedir({ id: "g1", decision: "borrar" }, fuera, "m.trycloudflare.com")).status).toBe(403);
        rpc.mockResolvedValue({ data: null, error: { message: "sin red" } });
        expect((await pedir({ id: "g1", decision: "borrar" }, fuera, "m.trycloudflare.com")).status).toBe(403);
        rpc.mockResolvedValue({ data: true, error: null });
        expect((await pedir({ id: "g1", decision: "borrar" }, fuera, "m.trycloudflare.com")).status).toBe(200);
    });

    it("un grupo que ya cambió no se puede aprobar, y una orden rara tampoco", async () => {
        const local = { "sec-fetch-site": "same-origin" };
        expect((await pedir({ id: "otro", decision: "borrar" }, local)).status).toBe(409);
        expect((await pedir({ id: "g1", decision: "todo" }, local)).status).toBe(400);
    });
});
