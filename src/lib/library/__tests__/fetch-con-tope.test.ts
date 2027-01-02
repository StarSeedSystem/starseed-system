import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { fetchConTope, fetchTextoConTope, fetchArrayBufferConTope, FETCH_TOPE_MS } from "@/lib/library/fetch-con-tope";

const URL_PRUEBA = "https://ejemplo.com/archivo.txt";

let fetchOriginal: typeof globalThis.fetch;

function crearFetchMock(conSignal: boolean = true) {
    return vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const signal = init?.signal;
        if (conSignal && signal instanceof AbortSignal) {
            if (signal.aborted) {
                const err = new DOMException("Aborted", "AbortError");
                throw err;
            }
            return new Promise<Response>((_, reject) => {
                signal.addEventListener("abort", () => {
                    reject(new DOMException("Aborted", "AbortError"));
                });
            });
        }
        return new Promise<Response>((resolve) => {
            resolve(new Response("ok", { status: 200 }));
        });
    }) as typeof fetch;
}

beforeEach(() => {
    fetchOriginal = globalThis.fetch;
    vi.useFakeTimers();
});

afterEach(() => {
    globalThis.fetch = fetchOriginal;
    vi.useRealTimers();
    vi.restoreAllMocks();
});

describe("fetchConTope", () => {
    it("devuelve texto cuando la petición tiene éxito", async () => {
        globalThis.fetch = vi.fn(async () =>
            new Response("contenido de prueba", { status: 200, headers: { "content-type": "text/plain" } })
        ) as typeof fetch;

        const promesa = fetchConTope(URL_PRUEBA, {}, "texto");
        await vi.advanceTimersByTimeAsync(100);
        const res = await promesa;

        expect(res.ok).toBe(true);
        expect(res.data).toBe("contenido de prueba");
    });

    it("devuelve ArrayBuffer cuando la petición tiene éxito y se pide arrayBuffer", async () => {
        const buffer = new TextEncoder().encode("binario").buffer;
        globalThis.fetch = vi.fn(async () =>
            new Response(buffer, { status: 200, headers: { "content-type": "application/octet-stream" } })
        ) as typeof fetch;

        const promesa = fetchConTope(URL_PRUEBA, {}, "arrayBuffer");
        await vi.advanceTimersByTimeAsync(100);
        const res = await promesa;

        expect(res.ok).toBe(true);
        expect(res.data).toEqual(buffer);
    });

    it("falla con mensaje claro cuando el servidor responde con error HTTP", async () => {
        globalThis.fetch = vi.fn(async () =>
            new Response("No encontrado", { status: 404 })
        ) as typeof fetch;

        const promesa = fetchConTope(URL_PRUEBA, {}, "texto");
        await vi.advanceTimersByTimeAsync(100);
        const res = await promesa;

        expect(res.ok).toBe(false);
        expect(res.error).toContain("404");
    });

    it("falla con mensaje de tiempo agotado cuando la petición tarda más de 15 s", async () => {
        globalThis.fetch = crearFetchMock(true);

        const promesa = fetchConTope(URL_PRUEBA, {}, "texto");

        await vi.advanceTimersByTimeAsync(FETCH_TOPE_MS + 100);

        const res = await promesa;

        expect(res.ok).toBe(false);
        expect(res.error).toBe("Tiempo de espera agotado: el servidor no respondió a tiempo (15 s).");
    });

    it("respeta un AbortSignal externo si se pasa en init", async () => {
        const controller = new AbortController();
        globalThis.fetch = crearFetchMock(true);

        const promesa = fetchConTope(URL_PRUEBA, { signal: controller.signal }, "texto");

        controller.abort();

        const res = await promesa;

        expect(res.ok).toBe(false);
        expect(res.error).toBe("Tiempo de espera agotado: el servidor no respondió a tiempo (15 s).");
    });
});

describe("fetchTextoConTope", () => {
    it("devuelve el texto cuando todo va bien", async () => {
        globalThis.fetch = vi.fn(async () =>
            new Response("hola mundo", { status: 200 })
        ) as typeof fetch;

        const promesa = fetchTextoConTope(URL_PRUEBA);
        await vi.advanceTimersByTimeAsync(100);
        const texto = await promesa;

        expect(texto).toBe("hola mundo");
    });

    it("lanza Error con mensaje claro en timeout", async () => {
        globalThis.fetch = crearFetchMock(true);

        const promesa = fetchTextoConTope(URL_PRUEBA);
        await vi.advanceTimersByTimeAsync(FETCH_TOPE_MS + 100);

        await expect(promesa).rejects.toThrow("Tiempo de espera agotado: el servidor no respondió a tiempo (15 s).");
    });
});

describe("fetchArrayBufferConTope", () => {
    it("devuelve ArrayBuffer cuando todo va bien", async () => {
        const buffer = new TextEncoder().encode("datos binarios").buffer;
        globalThis.fetch = vi.fn(async () =>
            new Response(buffer, { status: 200 })
        ) as typeof fetch;

        const promesa = fetchArrayBufferConTope(URL_PRUEBA);
        await vi.advanceTimersByTimeAsync(100);
        const data = await promesa;

        expect(data).toEqual(buffer);
    });

    it("lanza Error con mensaje claro en timeout", async () => {
        globalThis.fetch = crearFetchMock(true);

        const promesa = fetchArrayBufferConTope(URL_PRUEBA);
        await vi.advanceTimersByTimeAsync(FETCH_TOPE_MS + 100);

        await expect(promesa).rejects.toThrow("Tiempo de espera agotado: el servidor no respondió a tiempo (15 s).");
    });
});
