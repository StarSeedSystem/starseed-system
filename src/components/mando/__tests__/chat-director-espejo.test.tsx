import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";

/** Mock del cliente del espejo. */
function crearMockClienteEspejo() {
    return {
        feed: vi.fn(async ({ fuente, limite }: { fuente: string; limite?: number }) => {
            if ((crearMockClienteEspejo as any).feedOk) {
                return {
                    ok: true,
                    registros: (((crearMockClienteEspejo as any).registros ?? []) as unknown[]).map((r, i) => ({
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
                    latido: (crearMockClienteEspejo as any).latidoT ? { t: (crearMockClienteEspejo as any).latidoT, de: "a1" as const } : null,
                };
            }
            return { ok: false, estado: 503, error: "A1 no responde" };
        }),
        enviar: vi.fn(async () => {
            if ((crearMockClienteEspejo as any).enviarOk) return { ok: true, id: 1 };
            return {
                ok: false,
                estado: 0,
                codigo: (crearMockClienteEspejo as any).enviarCodigo,
                error: (crearMockClienteEspejo as any).enviarError ?? "Error espejo",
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

// Mock compartido del módulo puerta-chats
vi.mock("@/lib/chats-genesis/puerta-chats", () => ({
    crearClienteChatsGenesis: () => crearMockClienteEspejo(),
    TEXTOS_SIN_RED: { "sin-emparejar": "Sin emparejar" },
}));

describe("ChatDirector - fallback a espejo A1", () => {
    beforeEach(() => {
        cleanup();
        globalThis.fetch = nativoFetch;
        window.localStorage.clear();
        // Reset mock state
        (crearMockClienteEspejo as any).feedOk = false;
        (crearMockClienteEspejo as any).registros = [];
        (crearMockClienteEspejo as any).latidoT = undefined;
        (crearMockClienteEspejo as any).enviarOk = false;
        (crearMockClienteEspejo as any).enviarError = undefined;
        (crearMockClienteEspejo as any).enviarCodigo = undefined;
        vi.clearAllMocks();
    });

    afterEach(() => {
        globalThis.fetch = nativoFetch;
        window.localStorage.clear();
    });

    it("Mac caída + A1 ok → muestra mensajes del espejo y aviso", async () => {
        globalThis.fetch = mockFetchMacFalla();

        (crearMockClienteEspejo as any).feedOk = true;
        (crearMockClienteEspejo as any).registros = [
            { id: "md-e1", t: "2026-10-04T10:00:00Z", de: "alex", rol: "alex", tipo: "mensaje", texto: "Desde espejo", canal: "mando" },
            { id: "md-e2", t: "2026-10-04T10:01:00Z", de: "director", rol: "director", tipo: "respuesta", texto: "Recibido", canal: "mando" },
        ];
        (crearMockClienteEspejo as any).latidoT = new Date(Date.now() - 2 * 60 * 1000).toISOString();

        const { ChatDirector } = await import("../chat-director");
        render(<ChatDirector />);

        await waitFor(() => expect(screen.getByText("Desde espejo")).toBeInTheDocument());
        await waitFor(() => expect(screen.getByText("Recibido")).toBeInTheDocument());

        const aviso = await screen.findByRole("status");
        expect(aviso).toHaveTextContent(/Mensajes por el A1 \(espejo\)/);
        expect(aviso).toHaveTextContent(/La Mac no responde/);
        expect(aviso).toHaveTextContent(/2 min/);

        const mockEspejo = crearMockClienteEspejo();
        expect(mockEspejo.feed).toHaveBeenCalledWith(
            expect.objectContaining({ fuente: "direccion", limite: 150 }),
        );
    });

    it("Mac ok → no llama al espejo", async () => {
        globalThis.fetch = mockFetchMacOk([
            { id: "md-1", t: "2026-10-04T10:00:00Z", de: "alex", rol: "alex", tipo: "mensaje", texto: "Desde Mac", canal: "mando" },
        ]);

        (crearMockClienteEspejo as any).feedOk = true;

        const { ChatDirector } = await import("../chat-director");
        render(<ChatDirector />);

        await waitFor(() => expect(screen.getByText("Desde Mac")).toBeInTheDocument());

        const mockEspejo = crearMockClienteEspejo();
        expect(mockEspejo.feed).not.toHaveBeenCalled();

        expect(screen.queryByRole("status")).not.toBeInTheDocument();
    });

    it("Mac caída + A1 caída → aviso nombra ambos medios", async () => {
        globalThis.fetch = mockFetchMacFalla();

        (crearMockClienteEspejo as any).feedOk = false;

        const { ChatDirector } = await import("../chat-director");
        render(<ChatDirector />);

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
            return { ok: true, json: async () => ({}) } as Response;
        });

        (crearMockClienteEspejo as any).enviarOk = true;

        const { ChatDirector } = await import("../chat-director");
        render(<ChatDirector />);

        await waitFor(() => expect(screen.getByLabelText("Mensaje a la dirección")).toBeInTheDocument());

        const { fireEvent } = await import("@testing-library/react");
        fireEvent.change(screen.getByLabelText("Mensaje a la dirección"), { target: { value: "Test espejo" } });
        fireEvent.click(screen.getByText("Enviar", { selector: ".bg-violet-600" }));

        await waitFor(() => {
            const mockEspejo = crearMockClienteEspejo();
            expect(mockEspejo.enviar).toHaveBeenCalled();
        });

        const aviso = screen.queryByRole("status");
        if (aviso) {
            expect(aviso).not.toHaveTextContent(/no se envió/i);
        }
    });
});