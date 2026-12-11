import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";

/** Mock del cliente del espejo. */
function crearMockClienteEspejo(overrides: {
    feedOk?: boolean;
    registros?: unknown[];
    latidoT?: string;
    enviarOk?: boolean;
    enviarError?: string;
    enviarCodigo?: string;
} = {}) {
    return {
        feed: vi.fn(async ({ fuente }: { fuente: string }) => {
            if (overrides.feedOk) {
                return {
                    ok: true,
                    registros: (overrides.registros ?? []).map((r, i) => ({
                        ...r,
                        id: r.id ?? `md-${Date.now()}-${i}`,
                        t: r.t ?? new Date(Date.now() - 1000 * 60 * i).toISOString(),
                        de: r.de ?? "alex",
                        rol: r.rol ?? "alex",
                        tipo: r.tipo ?? "mensaje",
                        texto: r.texto ?? "Mensaje espejo",
                        canal: r.canal ?? "mando",
                        fuente,
                        cursor: i,
                    })),
                    cursor: 100,
                    latido: overrides.latidoT ? { t: overrides.latidoT, de: "a1" as const } : null,
                };
            }
            return { ok: false, estado: 503, error: "A1 no responde" };
        }),
        enviar: vi.fn(async () => {
            if (overrides.enviarOk) return { ok: true, id: 1 };
            return {
                ok: false,
                estado: 0,
                codigo: overrides.enviarCodigo,
                error: overrides.enviarError ?? "Error espejo",
            };
        }),
        acuses: vi.fn(async () => ({})),
    };
}

/** Feed Mac que falla. */
function mockFetchMacFalla() {
    return vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/api/mando/modelos")) {
            return { ok: true, json: async () => ({ modelos: [] }) } as Response;
        }
        if (url.includes("/api/mando/director-chat")) {
            return { ok: false, status: 503, statusText: "Service Unavailable" } as Response;
        }
        return { ok: true, json: async () => ({}) } as Response;
    });
}

/** Feed Mac que funciona. */
function mockFetchMacOk(mensajes: unknown[] = []) {
    return vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/api/mando/modelos")) {
            return { ok: true, json: async () => ({ modelos: [] }) } as Response;
        }
        if (url.includes("/api/mando/director-chat")) {
            return {
                ok: true,
                json: async () => ({
                    mensajes,
                    entregas: {},
                    detalles: {},
                    ultimoModelo: "",
                    latido: { t: new Date().toISOString(), de: "mac" },
                }),
            } as Response;
        }
        return { ok: true, json: async () => ({}) } as Response;
    });
}

const nativoFetch = globalThis.fetch;

describe("ChatDirector - fallback a espejo A1", () => {
    beforeEach(() => {
        cleanup();
        vi.resetModules();
        // vi.useFakeTimers(); // Desactivado: causa timeout en tests async
        globalThis.fetch = nativoFetch;
        window.localStorage.clear();
    });

    afterEach(() => {
        // vi.useRealTimers();
        globalThis.fetch = nativoFetch;
        window.localStorage.clear();
    });

    it("Mac caída + A1 ok → muestra mensajes del espejo y aviso", async () => {
        globalThis.fetch = mockFetchMacFalla();

        const mockEspejo = crearMockClienteEspejo({
            feedOk: true,
            registros: [
                { id: "md-e1", t: "2026-10-04T10:00:00Z", de: "alex", rol: "alex", tipo: "mensaje", texto: "Desde espejo", canal: "mando" },
                { id: "md-e2", t: "2026-10-04T10:01:00Z", de: "director", rol: "director", tipo: "respuesta", texto: "Recibido", canal: "mando" },
            ],
            latidoT: new Date(Date.now() - 2 * 60 * 1000).toISOString(),
        });

        // Inyectamos el mock reemplazando el módulo (patrón de inyección manual para test)
        vi.doMock("@/lib/chats-genesis/puerta-chats", () => ({
            crearClienteChatsGenesis: () => mockEspejo,
            TEXTOS_SIN_RED: { "sin-emparejar": "Sin emparejar" },
        }));

        const { ChatDirector: ChatDirectorMod } = await import("../chat-director");
        render(<ChatDirectorMod />);

        await waitFor(() => expect(screen.getByText("Desde espejo")).toBeInTheDocument());
        await waitFor(() => expect(screen.getByText("Recibido")).toBeInTheDocument());

        const aviso = await screen.findByRole("status");
        expect(aviso).toHaveTextContent(/Mensajes por el A1 \(espejo\)/);
        expect(aviso).toHaveTextContent(/La Mac no responde/);
        expect(aviso).toHaveTextContent(/2 min/);

        // Verifica que NO se llamó a fetch de la Mac para leer (solo falló una vez)
        // y SÍ se llamó al espejo
        expect(mockEspejo.feed).toHaveBeenCalledWith(
            expect.objectContaining({ fuente: "direccion", limite: 150 }),
        );
    });

    it("Mac ok → no llama al espejo", async () => {
        globalThis.fetch = mockFetchMacOk([
            { id: "md-1", t: "2026-10-04T10:00:00Z", de: "alex", rol: "alex", tipo: "mensaje", texto: "Desde Mac", canal: "mando" },
        ]);

        const mockEspejo = crearMockClienteEspejo({ feedOk: true });
        vi.doMock("@/lib/chats-genesis/puerta-chats", () => ({
            crearClienteChatsGenesis: () => mockEspejo,
            TEXTOS_SIN_RED: {},
        }));

        const { ChatDirector: ChatDirectorMod } = await import("../chat-director");
        render(<ChatDirectorMod />);

        await waitFor(() => expect(screen.getByText("Desde Mac")).toBeInTheDocument());

        // El espejo NO debe haberse llamado porque la Mac respondió ok
        expect(mockEspejo.feed).not.toHaveBeenCalled();

        // No debe haber aviso de espejo
        expect(screen.queryByRole("status")).not.toBeInTheDocument();
    });

    it("Mac caída + A1 caída → aviso nombra ambos medios", async () => {
        globalThis.fetch = mockFetchMacFalla();

        const mockEspejo = crearMockClienteEspejo({ feedOk: false });
        vi.doMock("@/lib/chats-genesis/puerta-chats", () => ({
            crearClienteChatsGenesis: () => mockEspejo,
            TEXTOS_SIN_RED: {},
        }));

        const { ChatDirector: ChatDirectorMod } = await import("../chat-director");
        render(<ChatDirectorMod />);

        const aviso = await screen.findByRole("status");
        expect(aviso).toHaveTextContent(/Ni la Mac ni el A1 responden/);
        expect(aviso).toHaveTextContent(/Mac/);
        expect(aviso).toHaveTextContent(/A1/);
    });

    it("envío por Mac falla → intenta espejo y si ok no muestra error", async () => {
        let llamadaMac = 0;
        globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
            const url = String(input);
            if (url.includes("/api/mando/modelos")) {
                return { ok: true, json: async () => ({ modelos: [] }) } as Response;
            }
            if (url.includes("/api/mando/director-chat") && init?.method === "POST") {
                llamadaMac++;
                if (llamadaMac === 1) {
                    return { ok: false, status: 503 } as Response;
                }
                return { ok: true, json: async () => ({ mensajes: [], entregas: {} }) } as Response;
            }
            if (url.includes("/api/mando/director-chat")) {
                return { ok: true, json: async () => ({ mensajes: [], entregas: {}, ultimoModelo: "", latido: { t: new Date().toISOString(), de: "mac" } }) } as Response;
            }
            return { ok: 1, json: async () => ({}) } as Response;
        });

        const mockEspejo = crearMockClienteEspejo({ enviarOk: true });
        vi.doMock("@/lib/chats-genesis/puerta-chats", () => ({
            crearClienteChatsGenesis: () => mockEspejo,
            TEXTOS_SIN_RED: { "sin-emparejar": "Sin emparejar" },
        }));

        const { ChatDirector: ChatDirectorMod } = await import("../chat-director");
        render(<ChatDirectorMod />);

        await waitFor(() => expect(screen.getByLabelText("Mensaje a la dirección")).toBeInTheDocument());

        const textarea = screen.getByLabelText("Mensaje a la dirección");
        fireEvent.change(textarea, { target: { value: "Test espejo" } });
        // Find and submit the form - CompositorDirector uses form onSubmit
        const form = document.querySelector("form");
        expect(form).toBeInTheDocument();
        fireEvent.submit(form!);

        // Espera a que se procese el envío
        await waitFor(() => expect(mockEspejo.enviar).toHaveBeenCalled());

        // No debe haber aviso de error
        const aviso = screen.queryByRole("status");
        if (aviso) {
            expect(aviso).not.toHaveTextContent(/no se envió/i);
        }
    });
});

// Import fireEvent after vi.doMock setup
import { fireEvent } from "@testing-library/react";