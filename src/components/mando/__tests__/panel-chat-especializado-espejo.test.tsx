import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// La primera prueba importa el componente en frío: en máquinas cargadas pasa de 20 s.
vi.setConfig({ testTimeout: 90000 });
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { fireEvent } from "@testing-library/react";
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
function mockFetchMacFalla(canal: string) {
    return vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes(`/api/mando/canales-direccion?canal=${encodeURIComponent(canal)}`)) {
            return { ok: false, status: 503, statusText: "Service Unavailable" } as Response;
        }
        if (url.includes("/api/mando/canales-direccion") && url.includes("POST")) {
            return { ok: false, status: 503, statusText: "Service Unavailable" } as Response;
        }
        return { ok: true, json: async () => ({}) } as Response;
    });
}

/** Feed Mac que funciona. */
function mockFetchMacOk(canal: string, mensajes: unknown[] = []) {
    return vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes(`/api/mando/canales-direccion?canal=${encodeURIComponent(canal)}`)) {
            return {
                ok: true,
                json: async () => ({
                    generadoEn: new Date().toISOString(),
                    canal,
                    perfil: { id: canal, nombre: "Test", nombreCorto: "Test", descripcion: "Desc", botTelegram: "@bot", botNombre: "Bot", puenteAstraura: "hermes-avisos", sesionHermesTitulo: "Test", rol: "Test", capacidades: [], herramientas: [], reglasClave: [], accionesRapidas: [], tono: "sky", medios: {}, nodos: [] },
                    vinculo: { hermesSesion: "sesion", hermesTitulo: "Test", telegramBot: "@bot", astrauraPuente: "Test", gatewayEstado: "ok", telegramGateway: "ok", sincronizado: true },
                    mensajes,
                    produccion: null,
                }),
            } as Response;
        }
        if (url.includes("/api/mando/canales-direccion") && url.includes("POST")) {
            return {
                ok: true,
                json: async () => ({ ok: true, telegram_ok: true, detalle: "ok" }),
            } as Response;
        }
        return { ok: true, json: async () => ({}) } as Response;
    });
}

const nativoFetch = globalThis.fetch;

describe("PanelChatEspecializado - fallback a espejo A1", () => {
    beforeEach(() => {
        cleanup();
        vi.resetModules();
        globalThis.fetch = nativoFetch;
        window.localStorage.clear();
    });

    afterEach(() => {
        vi.useRealTimers();
        globalThis.fetch = nativoFetch;
        window.localStorage.clear();
    });

    it("canal general: Mac caída + A1 ok → muestra mensajes del espejo y aviso", async () => {
        globalThis.fetch = mockFetchMacFalla("general");

        const mockEspejo = crearMockClienteEspejo({
            feedOk: true,
            registros: [
                { id: "md-e1", t: "2026-10-04T10:00:00Z", de: "alex", rol: "alex", tipo: "mensaje", texto: "Orden general", canal: "mando" },
            ],
            latidoT: new Date(Date.now() - 3 * 60 * 1000).toISOString(),
        });

        vi.doMock("@/lib/chats-genesis/puerta-chats", () => ({
            crearClienteChatsGenesis: () => mockEspejo,
            TEXTOS_SIN_RED: {},
        }));

        const { PanelChatEspecializado: PanelMod } = await import("../panel-chat-especializado");
        render(<PanelMod canal="general" modo="completo" />);

        await waitFor(() => expect(screen.getByText("Orden general")).toBeInTheDocument());

        const aviso = await screen.findByRole("status");
        expect(aviso).toHaveTextContent(/Mensajes por el A1 \(espejo\)/);
        expect(aviso).toHaveTextContent(/La Mac no responde/);
        expect(aviso).toHaveTextContent(/3 min/);

        expect(mockEspejo.feed).toHaveBeenCalledWith(
            expect.objectContaining({ fuente: "puente:hermes-avisos" }),
        );
    });

    it("canal audiovisual: Mac caída + A1 ok → usa fuente puente:peticiones", async () => {
        globalThis.fetch = mockFetchMacFalla("audiovisual");

        const mockEspejo = crearMockClienteEspejo({
            feedOk: true,
            registros: [
                { id: "md-e1", t: "2026-10-04T10:00:00Z", de: "alex", rol: "alex", tipo: "mensaje", texto: "Encargo video", canal: "mando" },
            ],
        });

        vi.doMock("@/lib/chats-genesis/puerta-chats", () => ({
            crearClienteChatsGenesis: () => mockEspejo,
            TEXTOS_SIN_RED: {},
        }));

        const { PanelChatEspecializado: PanelMod } = await import("../panel-chat-especializado");
        render(<PanelMod canal="audiovisual" modo="completo" />);

        await waitFor(() => expect(screen.getByText("Encargo video")).toBeInTheDocument());

        // Debe haber intentado con la primera fuente (puente:peticiones)
        expect(mockEspejo.feed).toHaveBeenCalledWith(
            expect.objectContaining({ fuente: "puente:peticiones" }),
        );
    });

    it("Mac ok → no llama al espejo", async () => {
        globalThis.fetch = mockFetchMacOk("general", [
            { id: "md-1", t: 1700000000, de: "alex", rol: "alex", tipo: "mensaje", texto: "Desde Mac", canal: "mando" },
        ]);

        const mockEspejo = crearMockClienteEspejo({ feedOk: true });
        vi.doMock("@/lib/chats-genesis/puerta-chats", () => ({
            crearClienteChatsGenesis: () => mockEspejo,
            TEXTOS_SIN_RED: {},
        }));

        const { PanelChatEspecializado: PanelMod } = await import("../panel-chat-especializado");
        render(<PanelMod canal="general" modo="completo" />);

        await waitFor(() => expect(screen.getByText("Desde Mac")).toBeInTheDocument());

        expect(mockEspejo.feed).not.toHaveBeenCalled();
        expect(screen.queryByRole("status")).not.toBeInTheDocument();
    });

    it("Mac caída + A1 caída → aviso nombra ambos medios", async () => {
        globalThis.fetch = mockFetchMacFalla("general");

        const mockEspejo = crearMockClienteEspejo({ feedOk: false });
        vi.doMock("@/lib/chats-genesis/puerta-chats", () => ({
            crearClienteChatsGenesis: () => mockEspejo,
            TEXTOS_SIN_RED: {},
        }));

        const { PanelChatEspecializado: PanelMod } = await import("../panel-chat-especializado");
        render(<PanelMod canal="general" modo="completo" />);

        const aviso = await screen.findByRole("status");
        expect(aviso).toHaveTextContent(/Ni la Mac ni el A1 responden/);
        expect(aviso).toHaveTextContent(/Mac/);
        expect(aviso).toHaveTextContent(/A1/);
    });

    it("envío por Mac falla → intenta espejo y si ok muestra confirmación", async () => {
        let llamadaMac = 0;
        globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
            const url = String(input);
            if (url.includes("/api/mando/canales-direccion?canal=general")) {
                return {
                    ok: true,
                    json: async () => ({
                        generadoEn: new Date().toISOString(),
                        canal: "general",
                        perfil: { id: "general", nombre: "Test", nombreCorto: "Test", descripcion: "Desc", botTelegram: "@bot", botNombre: "Bot", puenteAstraura: "hermes-avisos", sesionHermesTitulo: "Test", rol: "Test", capacidades: [], herramientas: [], reglasClave: [], accionesRapidas: [], tono: "sky", medios: {}, nodos: [] },
                        vinculo: { hermesSesion: "sesion", hermesTitulo: "Test", telegramBot: "@bot", astrauraPuente: "Test", gatewayEstado: "ok", telegramGateway: "ok", sincronizado: true },
                        mensajes: [],
                        produccion: null,
                    }),
                } as Response;
            }
            if (url.includes("/api/mando/canales-direccion") && init?.method === "POST") {
                llamadaMac++;
                if (llamadaMac === 1) {
                    return { ok: false, status: 503 } as Response;
                }
                return { ok: true, json: async () => ({ ok: true, telegram_ok: true }) } as Response;
            }
            return { ok: true, json: async () => ({}) } as Response;
        });

        const mockEspejo = crearMockClienteEspejo({ enviarOk: true });
        vi.doMock("@/lib/chats-genesis/puerta-chats", () => ({
            crearClienteChatsGenesis: () => mockEspejo,
            TEXTOS_SIN_RED: {},
        }));

        const { PanelChatEspecializado: PanelMod } = await import("../panel-chat-especializado");
        render(<PanelMod canal="general" modo="completo" />);

        await waitFor(() => expect(screen.getByPlaceholderText(/orden operativa/i)).toBeInTheDocument());

        const textarea = screen.getByPlaceholderText(/orden operativa/i);
        fireEvent.change(textarea, { target: { value: "Test espejo envío" } });
        fireEvent.click(screen.getByText("Enviar"));

        await waitFor(() => expect(mockEspejo.enviar).toHaveBeenCalled());

        const aviso = await screen.findByRole("status");
        expect(aviso).toHaveTextContent(/Enviado por el A1 \(espejo\)/);
    });
});
