import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "../route";

const EVENTO_EJEMPLO = {
    id: "123",
    t: "2026-11-28T10:00:00Z",
    datos: {
        v: 1,
        t: "2026-11-28T10:00:00Z",
        enjambre: { en_curso: 2, pendientes: 5, integradas_24h: 10, bloqueantes: 1, ultimas: [{ id: "TG1", estado: "en_curso" }] },
        publicacion: { fase: "ci", detalle: "Esperando CI", sha8: "abcdef12", pendientes: 3 },
        pruebas: { numero: 42, version: "0.5.1-prueba.42", estado: "en-curso", plataformas: [{ id: "escritorio", estado: "compilando" }] },
        mac: { disco_gb: 50.2, ram_libre_mb: 2048 },
    },
};

vi.mock("@/utils/supabase/server", () => {
    const mockSelect = vi.fn();
    const mockEq = vi.fn().mockReturnThis();
    const mockOrder = vi.fn().mockReturnThis();
    const mockLimit = vi.fn().mockReturnThis();
    const mockFrom = vi.fn().mockReturnValue({
        select: mockSelect.mockReturnValue({
            eq: mockEq,
            order: mockOrder,
            limit: mockLimit,
        }),
    });
    return {
        createClient: vi.fn().mockResolvedValue({
            from: mockFrom,
        }),
    };
});

import { createClient } from "@/utils/supabase/server";

function getMocks() {
    const client = vi.mocked(createClient);
    const lastCall = client.mock.results[client.mock.results.length - 1]?.value;
    if (!lastCall) return null;
    return (lastCall as Promise<{ from: ReturnType<typeof vi.fn> }>).then((c) => c.from);
}

describe("GET /api/direccion/estado", () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    async function setupMockEvento(evento: typeof EVENTO_EJEMPLO | null) {
        const mod = await import("@/utils/supabase/server");
        const client = await mod.createClient();
        const fromFn = client.from as ReturnType<typeof vi.fn>;
        const selectChain = fromFn.mock.results[0]?.value;
        if (selectChain) {
            (selectChain.select as ReturnType<typeof vi.fn>).mockResolvedValue({ data: evento ? [evento] : [], error: null });
        }
    }

    it("devuelve el último evento estado-direccion con antigüedad_s", async () => {
        await setupMockEvento(EVENTO_EJEMPLO);

        const response = await GET();

        expect(response).toBeInstanceOf(Response);
        expect(response.headers.get("Content-Type")).toContain("application/json");
        expect(response.headers.get("Cache-Control")).toBe("public, max-age=60");

        const body = await response.json();
        expect(body.v).toBe(1);
        expect(body.t).toBe("2026-11-28T10:00:00Z");
        expect(body.enjambre.en_curso).toBe(2);
        expect(body.publicacion.fase).toBe("ci");
        expect(body.pruebas.numero).toBe(42);
        expect(body.mac.disco_gb).toBe(50.2);
        expect(typeof body.antigüedad_s).toBe("number");
        expect(body.antigüedad_s).toBeGreaterThanOrEqual(0);
        expect(body.sin_datos).toBeUndefined();
    });

    it("devuelve sin_datos:true si no hay evento", async () => {
        await setupMockEvento(null);

        const response = await GET();

        expect(response.status).toBe(200);
        const body = await response.json();
        expect(body.v).toBe(1);
        expect(body.sin_datos).toBe(true);
        expect(body.enjambre).toBeUndefined();
        expect(response.headers.get("Cache-Control")).toBe("public, max-age=60");
    });

    it("devuelve sin_datos:true si hay error de Supabase", async () => {
        const mod = await import("@/utils/supabase/server");
        const client = await mod.createClient();
        const fromFn = client.from as ReturnType<typeof vi.fn>;
        const selectChain = fromFn.mock.results[0]?.value;
        if (selectChain) {
            (selectChain.select as ReturnType<typeof vi.fn>).mockResolvedValue({ data: null, error: { message: "error de conexión" } });
        }

        const response = await GET();

        expect(response.status).toBe(200);
        const body = await response.json();
        expect(body.v).toBe(1);
        expect(body.sin_datos).toBe(true);
    });

    it("incluye cabecera Cache-Control: public, max-age=60", async () => {
        await setupMockEvento(EVENTO_EJEMPLO);

        const response = await GET();

        expect(response.headers.get("Cache-Control")).toBe("public, max-age=60");
    });

    it("no acepta POST (Next.js devuelve 405)", async () => {
        const mod = await import("../route");
        expect(typeof mod.POST).toBe("undefined");
    });
});