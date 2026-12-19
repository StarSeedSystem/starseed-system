/**
 * Tests de la ruta /api/calendario/suscripcion — sin red real.
 * Usa fetch mockado para probar validaciones y límites.
 */
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { GET } from "../route";
import { NextRequest } from "next/server";

const ICS_EJEMPLO = `BEGIN:VCALENDAR
VERSION:2.0
BEGIN:VEVENT
DTSTART:20261220T100000Z
DTEND:20261220T110000Z
SUMMARY:Evento de prueba
END:VEVENT
END:VCALENDAR`;

function crearRequest(url: string): NextRequest {
  return new NextRequest(`http://localhost/api/calendario/suscripcion?url=${encodeURIComponent(url)}`);
}

function mockFetch(respuesta: { ok: boolean; status: number; statusText: string; body?: ReadableStream<Uint8Array>; headers?: Headers }) {
  const mock = vi.fn().mockResolvedValue(respuesta);
  vi.stubGlobal("fetch", mock);
  return mock;
}

function mockFetchConError(error: Error) {
  const mock = vi.fn().mockRejectedValue(error);
  vi.stubGlobal("fetch", mock);
  return mock;
}

function crearStream(chunks: Uint8Array[]): ReadableStream<Uint8Array> {
  let index = 0;
  return new ReadableStream({
    async pull(controller) {
      if (index < chunks.length) {
        controller.enqueue(chunks[index++]);
      } else {
        controller.close();
      }
    },
  });
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("GET /api/calendario/suscripcion — validaciones de entrada", () => {
  it("rechaza request sin parámetro url", async () => {
    const req = new NextRequest("http://localhost/api/calendario/suscripcion");
    const res = await GET(req);
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toContain("requerido");
  });

  it("rechaza URL que no es https:// ni webcal://", async () => {
    const req = crearRequest("http://example.com/cal.ics");
    const res = await GET(req);
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toContain("https://");
  });

  it("acepta webcal:// y lo convierte a https://", async () => {
    const mock = mockFetch({
      ok: true,
      status: 200,
      statusText: "OK",
      body: crearStream([new TextEncoder().encode(ICS_EJEMPLO)]),
      headers: new Headers({ "content-type": "text/calendar" }),
    });

    const req = crearRequest("webcal://example.com/cal.ics");
    const res = await GET(req);

    expect(res.status).toBe(200);
    expect(mock).toHaveBeenCalledWith(
      "https://example.com/cal.ics",
      expect.objectContaining({ headers: expect.objectContaining({ Accept: "text/calendar, text/plain, */*" }) })
    );
  });

  it("rechaza localhost", async () => {
    const req = crearRequest("https://localhost/cal.ics");
    const res = await GET(req);
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toContain("privadas");
  });

  it("rechaza 127.0.0.1", async () => {
    const req = crearRequest("https://127.0.0.1/cal.ics");
    const res = await GET(req);
    expect(res.status).toBe(400);
  });

  it("rechaza IP privada 192.168.x.x", async () => {
    const req = crearRequest("https://192.168.1.100/cal.ics");
    const res = await GET(req);
    expect(res.status).toBe(400);
  });

  it("rechaza IP privada 10.x.x.x", async () => {
    const req = crearRequest("https://10.0.0.1/cal.ics");
    const res = await GET(req);
    expect(res.status).toBe(400);
  });

  it("rechaza IP privada 172.16-31.x.x", async () => {
    const req = crearRequest("https://172.20.0.1/cal.ics");
    const res = await GET(req);
    expect(res.status).toBe(400);
  });

  it("rechaza link-local 169.254.x.x", async () => {
    const req = crearRequest("https://169.254.1.1/cal.ics");
    const res = await GET(req);
    expect(res.status).toBe(400);
  });

  it("rechaza .local", async () => {
    const req = crearRequest("https://miservidor.local/cal.ics");
    const res = await GET(req);
    expect(res.status).toBe(400);
  });
});

describe("GET /api/calendario/suscripcion — respuestas exitosas", () => {
  it("devuelve texto .ics con content-type correcto", async () => {
    mockFetch({
      ok: true,
      status: 200,
      statusText: "OK",
      body: crearStream([new TextEncoder().encode(ICS_EJEMPLO)]),
      headers: new Headers({ "content-type": "text/calendar" }),
    });

    const req = crearRequest("https://example.com/cal.ics");
    const res = await GET(req);

    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/calendar");
    const texto = await res.text();
    expect(texto).toContain("BEGIN:VCALENDAR");
    expect(texto).toContain("Evento de prueba");
  });

  it("maneja chunks múltiples", async () => {
    const parte1 = "BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\n";
    const parte2 = "DTSTART:20261220T100000Z\r\nSUMMARY:Evento\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n";
    mockFetch({
      ok: true,
      status: 200,
      statusText: "OK",
      body: crearStream([new TextEncoder().encode(parte1), new TextEncoder().encode(parte2)]),
      headers: new Headers({ "content-type": "text/plain" }),
    });

    const req = crearRequest("https://example.com/cal.ics");
    const res = await GET(req);
    const texto = await res.text();
    expect(texto).toContain("Evento");
  });
});

describe("GET /api/calendario/suscripcion — límites y errores", () => {
  it("rechaza archivo > 2 MB", async () => {
    const grande = "X".repeat(3 * 1024 * 1024);
    mockFetch({
      ok: true,
      status: 200,
      statusText: "OK",
      body: crearStream([new TextEncoder().encode(grande)]),
      headers: new Headers({ "content-type": "text/calendar" }),
    });

    const req = crearRequest("https://example.com/grande.ics");
    const res = await GET(req);
    expect(res.status).toBe(413);
    const json = await res.json();
    expect(json.error).toContain("2 MB");
  });

  it("timeout a los 10 segundos", async () => {
    const abortError = new DOMException("Aborted", "AbortError");
    mockFetchConError(abortError);

    const req = crearRequest("https://example.com/lento.ics");
    const res = await GET(req);

    expect(res.status).toBe(504);
    const json = await res.json();
    expect(json.error).toContain("10 s");
  });

  it("error de red genérico → 502", async () => {
    mockFetchConError(new Error("ENOTFOUND"));

    const req = crearRequest("https://example.com/cal.ics");
    const res = await GET(req);

    expect(res.status).toBe(502);
    const json = await res.json();
    expect(json.error).toContain("ENOTFOUND");
  });

  it("HTTP 404 del origen → 502", async () => {
    mockFetch({
      ok: false,
      status: 404,
      statusText: "Not Found",
      body: crearStream([]),
      headers: new Headers(),
    });

    const req = crearRequest("https://example.com/noexiste.ics");
    const res = await GET(req);

    expect(res.status).toBe(502);
    const json = await res.json();
    expect(json.error).toContain("404");
  });

  it("HTTP 500 del origen → 502", async () => {
    mockFetch({
      ok: false,
      status: 500,
      statusText: "Internal Server Error",
      body: crearStream([]),
      headers: new Headers(),
    });

    const req = crearRequest("https://example.com/error.ics");
    const res = await GET(req);

    expect(res.status).toBe(502);
  });
});