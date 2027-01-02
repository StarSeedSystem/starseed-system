// INT1222-K · Un archivo grande baja a trozos por varias neuronas a la vez y llega entero, en orden y una sola vez.
import { describe, expect, it, vi } from "vitest";
import { divisible, leerContentRange, pedirATrozos, type EstadoDescarga, type Pedir } from "@/lib/malla/internet-gratuito/descarga-trozos";

const MB = 1024 * 1024;
const URL_ARCHIVO = "https://archivos.ejemplo.org/modelo.bin";
const archivo = (n: number): Uint8Array => {
  const b = new Uint8Array(n);
  for (let i = 0; i < n; i++) b[i] = (i * 31 + (i >>> 11)) & 255;
  return b;
};
const huella = async (b: ArrayBuffer | Uint8Array): Promise<string> => Buffer.from(await crypto.subtle.digest("SHA-256", new Uint8Array(b))).toString("hex");

interface Pedida {
  rango: string | null;
  trozo: boolean;
  enviados: number;
  cortada: boolean;
}

/** Un sitio web y la malla hasta él. `ms`: lo que tarda cada pieza de 64 KB en una conexión. */
function sitio(datos: Uint8Array, op: { ms?: number; etag?: (n: number) => string; partes?: boolean; romper?: (n: number) => number | null; estado?: (n: number) => number | null; tarda?: (n: number) => number; msDe?: (n: number) => number } = {}) {
  const pedidas: Pedida[] = [];
  const pedir: Pedir = async (_url, init, trozo = false) => {
    const n = pedidas.length;
    const h = new Headers(init.headers);
    const rango = h.get("range");
    const p: Pedida = { rango, trozo, enviados: 0, cortada: false };
    pedidas.push(p);
    await new Promise((x) => setTimeout(x, op.tarda?.(n) ?? 0));
    const estado = op.estado?.(n);
    if (estado) return new Response("no", { status: estado });
    const m = op.partes === false ? null : /^bytes=(\d+)-(\d+)$/.exec(rango ?? "");
    const [desde, hasta] = m ? [Number(m[1]), Number(m[2]) + 1] : [0, datos.length];
    const tope = op.romper?.(n) ?? null;
    const senal = init.signal as AbortSignal;
    let pos = desde;
    const cuerpo = new ReadableStream<Uint8Array>({
      async pull(c) {
        await new Promise((r) => setTimeout(r, op.msDe?.(n) ?? op.ms ?? 0));
        if (senal.aborted) return c.error(senal.reason);
        if (tope !== null && pos - desde >= tope) return c.error(new TypeError("se fue la vecina"));
        if (pos >= hasta) return c.close();
        const b = datos.slice(pos, Math.min(hasta, pos + 64 * 1024));
        pos += b.length;
        p.enviados += b.length;
        c.enqueue(b);
      },
      cancel() {
        p.cortada = true;
      },
    });
    const cab: Record<string, string> = { "accept-ranges": "bytes", etag: op.etag?.(n) ?? '"v1"', "content-length": String(hasta - desde) };
    if (m) cab["content-range"] = `bytes ${desde}-${hasta - 1}/${datos.length}`;
    return new Response(cuerpo, { status: m ? 206 : 200, headers: cab });
  };
  return { pedir, pedidas };
}

describe("INT1222-K · descarga a trozos", () => {
  it("por tres neuronas a la vez llega idéntico, y casi nada se baja dos veces", async () => {
    const datos = archivo(12 * MB + 12_345);
    const { pedir, pedidas } = sitio(datos, { ms: 2 });
    let aLaVez = 0;
    const r = await pedirATrozos(pedir, { caminos: () => 3, alCambio: (e: EstadoDescarga) => (aLaVez = Math.max(aLaVez, e.aLaVez)) })(URL_ARCHIVO, { headers: { apikey: "a" } });
    expect(r.status).toBe(200);
    expect(r.headers.get("content-length")).toBe(String(datos.length));
    expect(await huella(await r.arrayBuffer())).toBe(await huella(datos));
    expect(aLaVez).toBe(3);
    expect(pedidas[0]).toMatchObject({ rango: null, trozo: false });
    expect(pedidas.slice(1).every((p) => p.rango && p.trozo)).toBe(true);
    // Lo único repetido es lo que ya venía de camino al soltar la primera conexión.
    expect(pedidas.reduce((a, p) => a + p.enviados, 0) - datos.length).toBeLessThan(256 * 1024);
  });

  // PSP0102F · medido el 02-01: una vecina por Bluetooth a 26 kb/s retenía 1 MB y frenaba lo que la otra ya había traído.
  it.each([0, 1])("una neurona muy lenta no frena a la rápida: suelta lo que le queda (conexión %i)", async (cual) => {
    const datos = archivo(8 * MB);
    const { pedir, pedidas } = sitio(datos, { msDe: (n) => (n === cual ? 120 : 2) });
    const r = await pedirATrozos(pedir, { caminos: () => 2, ahora: () => performance.now() * 100 })(URL_ARCHIVO, {});
    expect(await huella(await r.arrayBuffer())).toBe(await huella(datos));
    expect(pedidas[cual].enviados).toBeLessThan(640 * 1024);
    expect(pedidas.reduce((t, p) => t + p.enviados, 0) - datos.length).toBeLessThan(512 * 1024);
  });

  it("dos igual de lentas no se quitan partes entre sí", async () => {
    const datos = archivo(5 * MB);
    const { pedir, pedidas } = sitio(datos, { ms: 20 });
    const r = await pedirATrozos(pedir, { caminos: () => 2, ahora: () => performance.now() * 100 })(URL_ARCHIVO, {});
    expect(await huella(await r.arrayBuffer())).toBe(await huella(datos));
    expect(pedidas.length).toBeLessThanOrEqual(6);
  });

  it("con una sola neurona es una sola petición de principio a fin", async () => {
    const datos = archivo(6 * MB);
    const { pedir, pedidas } = sitio(datos);
    const r = await pedirATrozos(pedir, { caminos: () => 1 })(URL_ARCHIVO, {});
    expect(await huella(await r.arrayBuffer())).toBe(await huella(datos));
    expect(pedidas).toHaveLength(1);
  });

  it("si la neurona se va a mitad, otra sigue justo donde se quedó", async () => {
    const datos = archivo(6 * MB);
    const { pedir, pedidas } = sitio(datos, { romper: (n) => (n === 0 ? 2 * MB : null) });
    const r = await pedirATrozos(pedir, { caminos: () => 1, esperar: async () => undefined })(URL_ARCHIVO, {});
    expect(await huella(await r.arrayBuffer())).toBe(await huella(datos));
    expect(pedidas[1].rango).toMatch(new RegExp(`^bytes=${2 * MB}-`));
  });

  it("aguanta que se corten varias por el camino", async () => {
    const datos = archivo(9 * MB + 7);
    const { pedir } = sitio(datos, { ms: 1, romper: (n) => (n % 3 === 1 ? 300 * 1024 : null) });
    const r = await pedirATrozos(pedir, { caminos: () => 3, esperar: async () => undefined })(URL_ARCHIVO, {});
    expect(await huella(await r.arrayBuffer())).toBe(await huella(datos));
  });

  it("si el sitio dice que da partes y luego no, sigue la primera conexión sola", async () => {
    const datos = archivo(6 * MB);
    for (const op of [{ partes: false }, { estado: (n: number) => (n > 0 ? 403 : null) }, { partes: false, tarda: (n: number) => (n > 0 ? 250 : 0) }]) {
      const { pedir, pedidas } = sitio(datos, { ms: 1, ...op });
      const r = await pedirATrozos(pedir, { caminos: () => 3 })(URL_ARCHIVO, {});
      expect(await huella(await r.arrayBuffer())).toBe(await huella(datos));
      expect(pedidas.length).toBeLessThanOrEqual(3);
      expect(pedidas[0].enviados).toBe(datos.length);
    }
  });

  it("si el archivo cambia a mitad, falla en vez de mezclar dos versiones", async () => {
    const { pedir } = sitio(archivo(8 * MB), { ms: 1, etag: (n) => (n === 0 ? 'W/"v1"' : 'W/"v2"') });
    const r = await pedirATrozos(pedir, { caminos: () => 2 })(URL_ARCHIVO, {});
    await expect(r.arrayBuffer()).rejects.toThrow(/cambió/);
  });

  it("al cancelar se cortan todas las conexiones", async () => {
    const { pedir, pedidas } = sitio(archivo(16 * MB), { ms: 2 });
    const r = await pedirATrozos(pedir, { caminos: () => 4 })(URL_ARCHIVO, {});
    const lector = (r.body as ReadableStream<Uint8Array>).getReader();
    await lector.read();
    await vi.waitFor(() => expect(pedidas.length).toBe(4));
    await lector.cancel();
    const antes = pedidas.reduce((a, p) => a + p.enviados, 0);
    await new Promise((x) => setTimeout(x, 60));
    expect(pedidas.length).toBe(4);
    expect(pedidas.reduce((a, p) => a + p.enviados, 0) - antes).toBeLessThan(4 * 64 * 1024 + 1);
  });

  it("quien lee despacio no llena la memoria", async () => {
    const { pedir, pedidas } = sitio(archivo(60 * MB));
    const r = await pedirATrozos(pedir, { caminos: () => 4 })(URL_ARCHIVO, {});
    const lector = (r.body as ReadableStream<Uint8Array>).getReader();
    await lector.read();
    await new Promise((x) => setTimeout(x, 700));
    expect(pedidas.reduce((a, p) => a + p.enviados, 0)).toBeLessThan(26 * MB);
    await lector.cancel();
  });

  it("si la persona la para, no la retoma por otra neurona; si la pausa, espera", async () => {
    const datos = archivo(6 * MB);
    const parada = sitio(datos, { romper: (n) => (n === 0 ? MB : null) });
    const r1 = await pedirATrozos(parada.pedir, { caminos: () => 1, permiso: () => "no" })(URL_ARCHIVO, {});
    await expect(r1.arrayBuffer()).rejects.toThrow();
    expect(parada.pedidas).toHaveLength(1);

    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    try {
      let permiso: "si" | "espera" = "espera";
      const pausa = sitio(datos, { romper: (n) => (n === 0 ? MB : null) });
      const r2 = await pedirATrozos(pausa.pedir, { caminos: () => 1, permiso: () => permiso })(URL_ARCHIVO, {});
      const entero = r2.arrayBuffer();
      await new Promise((x) => setTimeout(x, 100));
      expect(pausa.pedidas).toHaveLength(1);
      permiso = "si";
      await vi.advanceTimersByTimeAsync(2_000);
      expect(await huella(await entero)).toBe(await huella(datos));
    } finally {
      vi.useRealTimers();
    }
  });

  it("lo pequeño, lo que ya pide una parte y lo que no se puede partir pasa tal cual", async () => {
    const cab = { "accept-ranges": "bytes", etag: '"a"', "content-length": String(8 * MB) };
    const r = (h: Record<string, string>, status = 200): Response => new Response("x", { status, headers: h });
    const nada = new Headers();
    expect(divisible("GET", nada, r(cab))).toEqual({ total: 8 * MB, sello: "etag" });
    expect(divisible("GET", nada, r({ ...cab, "content-length": "1000" }))).toBeNull();
    expect(divisible("GET", new Headers({ range: "bytes=0-9" }), r(cab, 206))).toBeNull();
    expect(divisible("POST", nada, r(cab))).toBeNull();
    expect(divisible("GET", nada, r({ "accept-ranges": "bytes", "content-length": String(8 * MB) }))).toBeNull();
    expect(divisible("GET", nada, r({ etag: '"a"', "content-length": String(8 * MB) }))).toBeNull();
    const chica = new Response("hola");
    expect(await pedirATrozos(async () => chica, { caminos: () => 3 })(URL_ARCHIVO, {})).toBe(chica);
    expect(leerContentRange("bytes 10-19/200")).toEqual({ desde: 10, total: 200 });
    expect(leerContentRange("items 0-9/*")).toBeNull();
  });
});
