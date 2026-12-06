import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { ChatDirector } from "../chat-director";
import { crearClienteChatsGenesis, type ClienteChatsGenesis } from "@/lib/chats-genesis/puerta-chats";
import { avisoAmbosCaidos, macNoResponde } from "@/lib/mando/canal-por-espejo";

const nativoFetch = globalThis.fetch;

function feedMac(mensajes: unknown[] = [], ultimoModelo = "") {
    return { ok: true, json: async () => ({ mensajes, entregas: {}, ultimoModelo }) };
}

function feedEspejo(registros: unknown[] = [], latido = null) {
    return { ok: true, registros, cursor: 0, latido };
}

describe("ChatDirector - fallback a espejo del A1", () => {
    let llamadasFetch: { url: string; init?: RequestInit }[] = [];
    let clienteEspejoMock: Partial<ClienteChatsGenesis> = {};

    beforeEach(() => {
        llamadasFetch.length = 0;
        globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
            const url = String(input);
            llamadasFetch.push({ url, init });
            if (url.includes("/api/mando/modelos")) {
                return { ok: true, json: async () => ({ modelos: [] }) } as Response;
            }
            // Por defecto, la Mac responde OK
            return feedMac([
                { id: "md-1-aaaa", t: "2026-10-04T10:00:00Z", de: "alex", rol: "alex", tipo: "mensaje", texto: "Hola", canal: "mando" },
            ]) as unknown as Response;
        };

        // Mock del cliente del espejo
        clienteEspejoMock = {
            feed: vi.fn(),
            enviar: vi.fn(),
            acuses: vi.fn(),
        };
    });

    afterEach(() => {
        cleanup();
        globalThis.fetch = nativoFetch;
        vi.clearAllMocks();
        window.localStorage.clear();
    });

    it("cuando la Mac responde OK, no llama al espejo y muestra mensajes", async () => {
        render(<ChatDirector />);
        await screen.findByText("Hola");
        expect(screen.queryByText(/Mensajes por el A1/)).not.toBeInTheDocument();
    });
});

describe("funciones puras de fallback (chat-director)", () => {
    it("macNoResponde detecta caída correctamente", () => {
        expect(macNoResponde(null)).toBe(true);
        expect(macNoResponde(0)).toBe(true);
        expect(macNoResponde(500)).toBe(true);
        expect(macNoResponde(503)).toBe(true);
        expect(macNoResponde(200)).toBe(false);
        expect(macNoResponde(401)).toBe(false);
    });

    it("avisoAmbosCaidos nombra ambos medios", () => {
        const aviso = avisoAmbosCaidos("HTTP 503", "timeout");
        expect(aviso).toContain("la Mac");
        expect(aviso).toContain("el espejo del A1");
        expect(aviso).toContain("HTTP 503");
        expect(aviso).toContain("timeout");
    });
});
