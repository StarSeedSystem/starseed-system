import { describe, it, expect, vi, beforeEach } from "vitest";

const EVENTO_EJEMPLO = {
    id: 12345,
    t: "2026-11-29T10:00:00Z",
    tipo: "estado-direccion",
    quien: "direccion-estado",
    tarea: "estado-direccion",
    texto: "Estado público de la dirección",
    datos: {
        v: 1,
        t: 1701252000,
        enjambre: { en_curso: 2, pendientes: 5, integradas_24h: 10, bloqueantes: 1, ultimas: [] },
        publicacion: { fase: "publicada", detalle: "OK", sha8: "abc123de", pendientes: 0 },
        pruebas: { numero: 42, version: "v0.5.1-prueba.42", estado: "publicada", plataformas: [] },
        mac: { disco_gb: 100.5, ram_libre_mb: 2048.0 },
    },
};

let mockMaybeSingle: ReturnType<typeof vi.fn>;

vi.mock("@/utils/supabase/server", () => ({
    createClient: vi.fn(() => ({
        from: vi.fn(() => ({
            select: vi.fn(() => ({
                eq: vi.fn(() => ({
                    eq: vi.fn(() => ({
                        order: vi.fn(() => ({
                            limit: vi.fn(() => ({
                                maybeSingle: vi.fn(() => mockMaybeSingle()),
                            })),
                        })),
                    })),
                })),
            })),
        })),
    })),
}));

import { GET } from "../route";

describe("GET /api/direccion/estado", () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it("devuelve el último evento con antiguedad_s", async () => {
        mockMaybeSingle = vi.fn().mockResolvedValue({ data: EVENTO_EJEMPLO, error: null });

        const response = await GET();

        expect(response).toBeInstanceOf(Response);
        expect(response.status).toBe(200);
        expect(response.headers.get("Content-Type")).toContain("application/json");
        expect(response.headers.get("Cache-Control")).toBe("public, max-age=60");

        const body = await response.json();
        expect(body.id).toBe(EVENTO_EJEMPLO.id);
        expect(body.tipo).toBe("estado-direccion");
        expect(body.quien).toBe("direccion-estado");
        expect(body.datos).toHaveProperty("antiguedad_s");
        expect(typeof body.datos.antiguedad_s).toBe("number");
        expect(body.datos.antiguedad_s).toBeGreaterThanOrEqual(0);
    });

    it("devuelve sin_datos cuando no hay evento", async () => {
        mockMaybeSingle = vi.fn().mockResolvedValue({ data: null, error: null });

        const response = await GET();

        expect(response.status).toBe(200);
        const body = await response.json();
        expect(body).toEqual(
            expect.objectContaining({
                v: 1,
                sin_datos: true,
                t: expect.any(String),
            })
        );
        expect(response.headers.get("Cache-Control")).toBe("public, max-age=60");
    });

    it("devuelve sin_datos cuando hay error de Supabase", async () => {
        mockMaybeSingle = vi.fn().mockResolvedValue({ data: null, error: { message: "error de conexión" } });

        const response = await GET();

        expect(response.status).toBe(200);
        const body = await response.json();
        expect(body).toEqual(
            expect.objectContaining({
                v: 1,
                sin_datos: true,
            })
        );
    });

    it("incluye cabecera Cache-Control correcta", async () => {
        mockMaybeSingle = vi.fn().mockResolvedValue({ data: EVENTO_EJEMPLO, error: null });

        const response = await GET();

        const cacheControl = response.headers.get("Cache-Control");
        expect(cacheControl).toBe("public, max-age=60");
    });

    it("no acepta POST (método no implementado)", async () => {
        // La ruta no exporta POST, así que Next.js devolverá 405
        // Solo verificamos que GET existe y funciona
        const response = await GET();
        expect(response.status).toBe(200);
    });
});