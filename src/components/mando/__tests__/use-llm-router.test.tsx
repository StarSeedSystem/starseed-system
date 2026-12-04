import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import type { RenderHookResult } from "@testing-library/react";
import { useDatosLLMRouter, type UseLLMRouterReturn, SONDEO_MS } from "../use-llm-router";

const fetchOriginal = globalThis.fetch;

function datosMock(extra: Partial<{
    modelos: Record<string, unknown>;
    rutas: Record<string, unknown>;
    ultimoExitoGlobal: unknown;
    orden: string[];
}> = {}) {
    return {
        modelos: extra.modelos ?? {},
        rutas: extra.rutas ?? {
            freellmapi: { fallosConsecutivos: 0, ultimoExito: "2026-11-20T09:00:00Z", ultimoFallo: null, penalizadoHasta: null },
            nim: { fallosConsecutivos: 0, ultimoExito: "2026-11-20T09:30:00Z", ultimoFallo: null, penalizadoHasta: null },
            openrouter_free: { fallosConsecutivos: 1, ultimoExito: null, ultimoFallo: "2026-11-20T09:45:00Z", penalizadoHasta: null },
            hermes: { fallosConsecutivos: 0, ultimoExito: null, ultimoFallo: null, penalizadoHasta: null },
            antigravity: { fallosConsecutivos: 0, ultimoExito: null, ultimoFallo: null, penalizadoHasta: null },
        },
        ultimoExitoGlobal: extra.ultimoExitoGlobal ?? { modelo: "minimax-m3.1-flash", ruta: "nim", timestamp: "2026-11-20T09:30:00Z" },
        orden: extra.orden ?? ["nim", "freellmapi", "hermes", "antigravity", "openrouter_free"],
        generadoEn: "2026-11-20T10:00:00Z",
    };
}

let fetchMock: ReturnType<typeof vi.fn> = vi.fn();

function esperarCarga(hook: RenderHookResult<UseLLMRouterReturn, undefined>) {
    return act(async () => {
        for (let i = 0; i < 50; i++) {
            if (!hook.result.current?.cargando) return;
            await new Promise(r => setTimeout(r, 10));
        }
    });
}

beforeEach(() => {
    fetchMock.mockImplementation(() => Promise.resolve(new Response(JSON.stringify({ datos: datosMock(), orden: datosMock().orden }), { status: 200 })));
    globalThis.fetch = fetchMock;
    Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
});

afterEach(() => {
    cleanup();
    globalThis.fetch = fetchOriginal;
    vi.restoreAllMocks();
});

describe("useDatosLLMRouter", () => {
    it("expone la interfaz correcta al montar", () => {
        const { result } = renderHook(() => useDatosLLMRouter());

        expect(result.current).toHaveProperty("datos");
        expect(result.current).toHaveProperty("cargando");
        expect(result.current).toHaveProperty("error");
        expect(result.current).toHaveProperty("recargar");
        expect(typeof result.current.recargar).toBe("function");
    });

    it("llama a fetch al montar y carga datos", async () => {
        const hook = renderHook(() => useDatosLLMRouter());

        await esperarCarga(hook);

        expect(fetchMock).toHaveBeenCalledWith("/api/mando/llm-router", { cache: "no-store" });
        expect(hook.result.current.datos).not.toBeNull();
        expect(hook.result.current.datos?.modelos).toEqual({});
        expect(hook.result.current.datos?.rutas).toHaveProperty("freellmapi");
        expect(hook.result.current.error).toBeNull();
        expect(hook.result.current.cargando).toBe(false);
    });

    it("muestra último éxito global", async () => {
        const hook = renderHook(() => useDatosLLMRouter());

        await esperarCarga(hook);

        expect(hook.result.current.datos?.ultimoExitoGlobal).toEqual({
            modelo: "minimax-m3.1-flash",
            ruta: "nim",
            timestamp: "2026-11-20T09:30:00Z",
        });
    });

    it("ordena rutas por salud (orden del API)", async () => {
        const hook = renderHook(() => useDatosLLMRouter());

        await esperarCarga(hook);

        expect(hook.result.current.datos?.orden).toEqual([
            "nim",
            "freellmapi",
            "hermes",
            "antigravity",
            "openrouter_free",
        ]);
    });

    it("maneja error de red", async () => {
        fetchMock.mockImplementation(() => Promise.reject(new Error("Network error")));
        const hook = renderHook(() => useDatosLLMRouter());

        await esperarCarga(hook);

        expect(hook.result.current.error).toContain("No se pudo leer el enrutador");
        expect(hook.result.current.datos).toBeNull();
        expect(hook.result.current.cargando).toBe(false);
    });

    it("maneja HTTP error", async () => {
        fetchMock.mockImplementation(() => Promise.resolve(new Response(JSON.stringify({ error: "Internal Server Error" }), { status: 500 })));
        const hook = renderHook(() => useDatosLLMRouter());

        await esperarCarga(hook);

        expect(hook.result.current.error).toContain("Internal Server Error");
        expect(hook.result.current.cargando).toBe(false);
    });

    it("recargar vuelve a llamar a fetch", async () => {
        const hook = renderHook(() => useDatosLLMRouter());

        await esperarCarga(hook);
        const llamadasIniciales = fetchMock.mock.calls.length;

        await act(async () => {
            await hook.result.current.recargar();
        });

        await esperarCarga(hook);

        expect(fetchMock.mock.calls.length).toBeGreaterThan(llamadasIniciales);
    });
});
