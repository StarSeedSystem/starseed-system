/** PRU1128A · test que FALLA si crear() no pasa escribirResultado al ActorBanco.
 * Monta el actor real de app.ts con fetch simulado y comprueba el POST a /api/banco-llamadas.
 * Puro, sin node:*, sin vi.mock, sin importar route.ts. Usa { describe, it, expect } de vitest.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

const ORIGINAL_FETCH = globalThis.fetch;

beforeEach(() => {
    globalThis.fetch = vi.fn();
});

afterEach(() => {
    globalThis.fetch = ORIGINAL_FETCH;
    vi.clearAllMocks();
});

describe("app.ts crear() pasa escribirResultado al ActorBanco", () => {
    it("crear() inyecta escribirResultado que hace POST a /api/banco-llamadas con tipo resultado-prueba", async () => {
        // Simular fetch para GET /api/banco-llamadas (leer orden)
        const fetchMock = vi.fn()
            .mockResolvedValueOnce({
                ok: true,
                json: async () => ({ disponible: true, orden: null, calma: null }),
            })
            .mockResolvedValueOnce({
                ok: true,
                json: async () => ({ ok: true }),
            });
        globalThis.fetch = fetchMock;

        // Importar crear() dinámicamente para evitar efectos de módulo
        const { crear } = await import("../app");
        const actor = crear();

        // Verificar que escribirResultado existe en las dependencias del actor
        // El actor es una instancia de ActorBanco, accedemos a su propiedad privada d.escribirResultado
        // Como es privado, lo probamos llamándolo y verificando el fetch
        const deps = (actor as unknown as { d: { escribirResultado?: (id: string, resultado: { ok: boolean; motivo: string }) => Promise<void> } }).d;
        expect(typeof deps.escribirResultado).toBe("function");

        // Llamar a escribirResultado y verificar el POST
        await deps.escribirResultado!("prueba-123", { ok: true, motivo: "aceptada" });

        // Verificar que se hizo el POST correcto
        const postCalls = fetchMock.mock.calls.filter((call) => {
            const body = call[1]?.body;
            return body && JSON.parse(body as string).tipo === "resultado-prueba";
        });
        expect(postCalls).toHaveLength(1);
        const [url, options] = postCalls[0];
        expect(url).toBe("/api/banco-llamadas");
        expect(options?.method).toBe("POST");
        const body = JSON.parse(options?.body as string);
        expect(body).toEqual({
            tipo: "resultado-prueba",
            id: "prueba-123",
            resultado: { ok: true, motivo: "aceptada" },
        });
    });

    it("escribirResultado maneja errores de red sin lanzar", async () => {
        const fetchMock = vi.fn()
            .mockResolvedValueOnce({
                ok: true,
                json: async () => ({ disponible: true, orden: null, calma: null }),
            })
            .mockRejectedValueOnce(new Error("Network error"));
        globalThis.fetch = fetchMock;

        const { crear } = await import("../app");
        const actor = crear();
        const deps = (actor as unknown as { d: { escribirResultado?: (id: string, resultado: { ok: boolean; motivo: string }) => Promise<void> } }).d;

        // No debe lanzar aunque fetch falle
        await expect(deps.escribirResultado!("prueba-456", { ok: false, motivo: "fallo" })).resolves.toBeUndefined();
    });
});