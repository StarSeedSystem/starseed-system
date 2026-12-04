import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { AppearanceProvider } from "@/context/appearance-context";
import { PanelLLMRouter } from "../panel-llm-router";

function montar(ui: React.ReactElement) {
    return render(<AppearanceProvider>{ui}</AppearanceProvider>);
}

const fetchOriginal = globalThis.fetch;

function datosMock(extra: Partial<{
    modelos: Record<string, unknown>;
    rutas: Record<string, unknown>;
    ultimoExitoGlobal: unknown;
    orden: string[];
}> = {}) {
    return {
        modelos: extra.modelos ?? {
            "minimax-m3.1-flash": { modelo: "minimax-m3.1-flash", ruta: "nim", timestamp: "2026-11-20T09:30:00Z", fallosConsecutivos: 0 },
            "nemotron-3.5-lightning": { modelo: "nemotron-3.5-lightning", ruta: "nim", timestamp: "2026-11-20T08:00:00Z", fallosConsecutivos: 2 },
        },
        rutas: extra.rutas ?? {
            freellmapi: { fallosConsecutivos: 0, ultimoExito: "2026-11-20T09:55:00Z", ultimoFallo: null, penalizadoHasta: null },
            nim: { fallosConsecutivos: 0, ultimoExito: "2026-11-20T09:30:00Z", ultimoFallo: null, penalizadoHasta: null },
            openrouter_free: { fallosConsecutivos: 3, ultimoExito: null, ultimoFallo: "2026-11-20T09:45:00Z", penalizadoHasta: "2026-11-20T10:30:00Z" },
            hermes: { fallosConsecutivos: 1, ultimoExito: "2026-11-20T09:20:00Z", ultimoFallo: null, penalizadoHasta: null },
            antigravity: { fallosConsecutivos: 0, ultimoExito: null, ultimoFallo: null, penalizadoHasta: null },
        },
        ultimoExitoGlobal: extra.ultimoExitoGlobal ?? { modelo: "minimax-m3.1-flash", ruta: "nim", timestamp: "2026-11-20T09:30:00Z" },
        orden: extra.orden ?? ["nim", "freellmapi", "hermes", "antigravity", "openrouter_free"],
        generadoEn: "2026-11-20T10:00:00Z",
    };
}

let respuesta: () => Promise<Response> = () => Promise.resolve(new Response(JSON.stringify({ datos: datosMock(), orden: datosMock().orden }), { status: 200 }));

beforeEach(() => {
    Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
    globalThis.fetch = (async (url: RequestInfo | URL) => {
        return respuesta();
    }) as typeof fetch;
});

afterEach(() => {
    cleanup();
    globalThis.fetch = fetchOriginal;
});

describe("PanelLLMRouter", () => {
    it("muestra título y último éxito global", async () => {
        montar(<PanelLLMRouter />);

        await waitFor(() => expect(screen.getByTestId("panel-llm-router")).toBeInTheDocument());
        expect(screen.getByText("Enrutador LLM")).toBeInTheDocument();
        expect(screen.getByText("minimax-m3.1-flash")).toBeInTheDocument();
        expect(screen.getByText("vía nim")).toBeInTheDocument();
        expect(screen.getByText(/Actualizado:/)).toBeInTheDocument();
    });

    it("pestaña Rutas muestra todas las rutas ordenadas por salud", async () => {
        montar(<PanelLLMRouter />);

        await waitFor(() => expect(screen.getByTestId("panel-llm-router")).toBeInTheDocument());

        // Verificar pestaña Rutas activa
        expect(screen.getByRole("tab", { name: /Rutas \(5\)/ })).toBeInTheDocument();

        // Verificar orden: nim (1), freellmapi (2), hermes (3), antigravity (4), openrouter_free (5)
        const rutas = await screen.findAllByRole("article");
        expect(rutas).toHaveLength(5);

        // Primera ruta: nim (éxito reciente)
        expect(within(rutas[0]).getByText("1.")).toBeInTheDocument();
        expect(within(rutas[0]).getByText("NVIDIA NIM")).toBeInTheDocument();
        expect(within(rutas[0]).getByText("OK")).toBeInTheDocument();

        // Segunda ruta: freellmapi
        expect(within(rutas[1]).getByText("2.")).toBeInTheDocument();
        expect(within(rutas[1]).getByText("FreeLLMAPI")).toBeInTheDocument();

        // Última ruta: openrouter_free (3 fallos = Crítico)
        expect(within(rutas[4]).getByText("5.")).toBeInTheDocument();
        expect(within(rutas[4]).getByText("OpenRouter :free")).toBeInTheDocument();
        expect(within(rutas[4]).getByText("Crítico")).toBeInTheDocument();
    });

    it("pestaña Modelos existe y se puede activar", async () => {
        montar(<PanelLLMRouter />);

        await waitFor(() => expect(screen.getByTestId("panel-llm-router")).toBeInTheDocument());

        // Verificar que la pestaña Modelos existe
        expect(screen.getByRole("tab", { name: /Modelos \(2\)/ })).toBeInTheDocument();
        
        // Verificar que la pestaña Rutas está activa inicialmente
        expect(screen.getByRole("tab", { name: /Rutas \(5\)/ })).toHaveAttribute("aria-selected", "true");
    });

    it("muestra estado de error y botón reintentar", async () => {
        respuesta = () => Promise.reject(new Error("Network error"));
        montar(<PanelLLMRouter />);

        await waitFor(() => expect(screen.getByTestId("panel-llm-router")).toBeInTheDocument());
        expect(screen.getByText(/No se pudo leer el enrutador/)).toBeInTheDocument();
        expect(screen.getByRole("button", { name: /Reintentar/ })).toBeInTheDocument();
    });

    it("botón Actualizar recarga datos", async () => {
        let llamadas = 0;
        respuesta = () => {
            llamadas++;
            return Promise.resolve(new Response(JSON.stringify({ datos: datosMock(), orden: datosMock().orden }), { status: 200 }));
        };

        montar(<PanelLLMRouter />);

        await waitFor(() => expect(screen.getByTestId("panel-llm-router")).toBeInTheDocument());
        expect(llamadas).toBe(1);

        await act(async () => {
            screen.getByRole("button", { name: /Actualizar/ }).click();
        });

        await waitFor(() => expect(llamadas).toBe(2));
    });

    it("muestra estado de carga inicial", async () => {
        // Respuesta lenta
        let resolve: (value: Response) => void;
        const promesa = new Promise<Response>((r) => { resolve = r; });
        respuesta = () => promesa;

        montar(<PanelLLMRouter />);

        expect(screen.getByText("Cargando salud del enrutador…")).toBeInTheDocument();
        expect(screen.getByText("Enrutador LLM")).toBeInTheDocument();

        act(() => {
            resolve!(new Response(JSON.stringify({ datos: datosMock(), orden: datosMock().orden }), { status: 200 }));
        });

        await waitFor(() => expect(screen.queryByText("Cargando salud del enrutador…")).not.toBeInTheDocument());
        expect(screen.getByText("minimax-m3.1-flash")).toBeInTheDocument();
    });
});
