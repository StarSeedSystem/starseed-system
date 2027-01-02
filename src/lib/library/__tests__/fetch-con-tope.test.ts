import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchArrayBufferConTope, fetchTextoConTope, TiempoAgotadoError } from "@/lib/library/fetch-con-tope";

const URL_PRUEBA = "https://ejemplo.com/archivo.txt";
const TOPE = 60;
const responder = (r: () => Response | Promise<Response>) => vi.stubGlobal("fetch", vi.fn(async () => r()));
const espera = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

/** Cuerpo que entrega trozos cada `cada` ms; si `cierra` es falso, se queda parado al final. */
function cuerpo(trozos: string[], cada: number, cierra = true) {
  return new ReadableStream<Uint8Array>({
    async start(c) {
      for (const t of trozos) {
        await espera(cada);
        c.enqueue(new TextEncoder().encode(t));
      }
      if (cierra) c.close();
    },
  });
}

afterEach(() => vi.unstubAllGlobals());

describe("leer un archivo con tope", () => {
  it("devuelve el texto, con acentos partidos entre trozos, y los bytes", async () => {
    responder(() => new Response("canción ñ"));
    expect(await fetchTextoConTope(URL_PRUEBA)).toBe("canción ñ");
    responder(() => new Response(new Uint8Array([1, 2, 3])));
    expect([...new Uint8Array(await fetchArrayBufferConTope(URL_PRUEBA))]).toEqual([1, 2, 3]);
  });

  it("avisa de tiempo agotado si el servidor no contesta", async () => {
    responder(() => new Promise<Response>(() => {}));
    await expect(fetchTextoConTope(URL_PRUEBA, {}, TOPE)).rejects.toBeInstanceOf(TiempoAgotadoError);
  });

  it("avisa de tiempo agotado si la descarga se queda parada a medias", async () => {
    responder(() => new Response(cuerpo(["a"], 5, false)));
    await expect(fetchArrayBufferConTope(URL_PRUEBA, {}, TOPE)).rejects.toBeInstanceOf(TiempoAgotadoError);
  });

  it("NO corta una descarga lenta que sigue avanzando, aunque dure más que el tope", async () => {
    responder(() => new Response(cuerpo(["a", "b", "c", "d", "e", "f"], 25)));
    const inicio = Date.now();
    expect(await fetchTextoConTope(URL_PRUEBA, {}, TOPE)).toBe("abcdef");
    expect(Date.now() - inicio).toBeGreaterThan(TOPE);
  });

  it("un error del servidor o una cancelación no se confunden con tiempo agotado", async () => {
    responder(() => new Response("no", { status: 404 }));
    await expect(fetchTextoConTope(URL_PRUEBA)).rejects.toThrow("404");

    vi.stubGlobal("fetch", vi.fn((_: string, init: RequestInit) => new Promise((_ok, no) => {
      init.signal?.addEventListener("abort", () => no(new DOMException("cancelado", "AbortError")));
    })));
    const control = new AbortController();
    const p = fetchTextoConTope(URL_PRUEBA, { signal: control.signal });
    control.abort();
    await expect(p).rejects.toMatchObject({ name: "AbortError" });
  });
});
