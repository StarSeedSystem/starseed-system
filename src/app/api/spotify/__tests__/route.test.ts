/**
 * /api/spotify — Spotify con la cuenta de cada persona (NFC1126M · §11).
 * Tests con fetch simulado, sin red real.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { GET, POST } from "../route";

const BASE_URL = "http://localhost/api/spotify";

const req = (url: string, init: RequestInit = {}) => new Request(url, { ...init, headers: { "content-type": "application/json", ...init.headers } });

function mockFetch(responses: Array<{ status: number; json?: unknown }>) {
  let i = 0;
  vi.stubGlobal("fetch", vi.fn(async () => {
    const r = responses[i++];
    if (!r) throw new Error("Mock fetch called more times than responses provided");
    const hasBody = r.status !== 204 && r.status !== 100 && r.status !== 101 && r.status !== 304;
    return new Response(hasBody && r.json !== undefined ? JSON.stringify(r.json) : null, {
      status: r.status,
      headers: hasBody ? { "content-type": "application/json" } : {},
    });
  }));
}

function mockFetchError() {
  vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("red"); }));
}

afterEach(() => vi.unstubAllGlobals());

describe("GET /api/spotify?accion=autorizar", () => {
  it("devuelve URL de autorización con PKCE y sin client_secret", async () => {
    process.env.SPOTIFY_CLIENT_ID = "cli-test";
    const r = await GET(req(`${BASE_URL}?accion=autorizar&desafio=d1&estado=e1&redirect=https%3A%2F%2Fx%2Fcb`));
    expect(r.status).toBe(200);
    const j = await r.json();
    expect(j.url).toContain("accounts.spotify.com/authorize");
    expect(j.url).toContain("client_id=cli-test");
    expect(j.url).toContain("code_challenge_method=S256");
    expect(j.url).toContain("code_challenge=d1");
    expect(j.url).toContain("state=e1");
    expect(j.url).not.toContain("client_secret");
  });

  it("rechaza si falta client_id en el servidor", async () => {
    delete process.env.SPOTIFY_CLIENT_ID;
    const r = await GET(req(`${BASE_URL}?accion=autorizar&desafio=d1&estado=e1&redirect=https%3A%2F%2Fx%2Fcb`));
    expect(r.status).toBe(503);
    expect((await r.json()).error).toMatch(/configurado/);
  });

  it("rechaza si faltan parámetros", async () => {
    process.env.SPOTIFY_CLIENT_ID = "cli-test";
    const r = await GET(req(`${BASE_URL}?accion=autorizar`));
    expect(r.status).toBe(400);
    expect((await r.json()).error).toMatch(/Faltan/);
  });
});

describe("GET /api/spotify?accion=estado (sin Authorization)", () => {
  it("responde 401 sin token", async () => {
    const r = await GET(req(`${BASE_URL}?accion=estado&neurona=test`));
    expect(r.status).toBe(401);
    expect((await r.json()).error).toMatch(/Inicia sesión/);
  });
});

describe("GET /api/spotify?accion=estado (con token, fetch simulado)", () => {
  const tokenVal = "token-123";
  const headers = { authorization: `Bearer ${tokenVal}` };

  it("devuelve estado completo con Premium", async () => {
    mockFetch([
      { status: 200, json: { product: "premium" } }, // /me
      { status: 200, json: { devices: [{ id: "a", name: "Salón", type: "Speaker", is_active: true, volume_percent: 50, is_restricted: false }] } }, // /me/player/devices
      { status: 200, json: { currently_playing: { uri: "spotify:track:1", name: "Uno", duration_ms: 1000, artists: [{ name: "A" }] }, queue: [{ uri: "spotify:track:2", name: "Dos", duration_ms: 2000, artists: [{ name: "B" }] }] } }, // /me/player/queue
    ]);
    const r = await GET(req(`${BASE_URL}?accion=estado&neurona=neurona-1`, { headers }));
    expect(r.status).toBe(200);
    const j = await r.json();
    expect(j.premium).toBe(true);
    expect(j.aparatos).toHaveLength(1);
    expect(j.aparatos[0].id).toBe("a");
    expect(j.cola.sonando?.nombre).toBe("Uno");
    expect(j.cola.siguientes).toHaveLength(1);
    expect(j.fuentes).toHaveLength(2);
    expect(j.fuentes[0]).toMatchObject({ id: "spotify:track:1", tipo: "app", aportadaPor: "neurona-1" });
    expect(j.enlaces).toBeUndefined();
  });

  it("sin Premium: premium=false, aviso, aparatos, cola, fuentes y enlaces", async () => {
    mockFetch([
      { status: 200, json: { product: "free" } },
      { status: 200, json: { devices: [] } },
      { status: 200, json: { currently_playing: null, queue: [{ uri: "spotify:track:3", name: "Tres", duration_ms: 3000, artists: [{ name: "C" }] }] } },
    ]);
    const r = await GET(req(`${BASE_URL}?accion=estado&neurona=neurona-1`, { headers }));
    expect(r.status).toBe(200);
    const j = await r.json();
    expect(j.premium).toBe(false);
    expect(j.aviso).toMatch(/Premium/);
    expect(j.aparatos).toEqual([]);
    expect(j.cola.sonando).toBeNull();
    expect(j.cola.siguientes).toHaveLength(1);
    expect(j.fuentes).toHaveLength(1);
    expect(j.enlaces).toHaveLength(1);
    expect(j.enlaces[0]).toEqual({ uri: "spotify:track:3", url: "https://open.spotify.com/track/3" });
  });

  it("token caducado (401 de /me) devuelve 401", async () => {
    mockFetch([
      { status: 401, json: { error: { message: "expired" } } }, // /me
      { status: 200, json: { devices: [] } }, // /me/player/devices
      { status: 200, json: { currently_playing: null, queue: [] } }, // /me/player/queue
    ]);
    const r = await GET(req(`${BASE_URL}?accion=estado`, { headers }));
    expect(r.status).toBe(401);
    expect((await r.json()).error).toMatch(/caducó/);
  });

  it("error de red devuelve 502", async () => {
    mockFetchError();
    const r = await GET(req(`${BASE_URL}?accion=estado`, { headers }));
    expect(r.status).toBe(502);
    expect((await r.json()).error).toMatch(/reintenta/);
  });
});

describe("POST /api/spotify (control)", () => {
  const tokenVal = "token-123";
  const headers = { authorization: `Bearer ${tokenVal}`, "content-type": "application/json" };

  it("sin token devuelve 401", async () => {
    const r = await POST(req(BASE_URL, { method: "POST", body: JSON.stringify({ accion: { tipo: "pausar" } }) }));
    expect(r.status).toBe(401);
  });

  it("sin acción devuelve 400", async () => {
    const r = await POST(req(BASE_URL, { method: "POST", headers, body: JSON.stringify({}) }));
    expect(r.status).toBe(400);
    expect((await r.json()).error).toMatch(/Falta/);
  });

  it("sin Premium devuelve 403 con motivo y soloEnlaces", async () => {
    mockFetch([{ status: 200, json: { product: "free" } }]);
    const r = await POST(req(BASE_URL, { method: "POST", headers, body: JSON.stringify({ accion: { tipo: "pausar" } }) }));
    expect(r.status).toBe(403);
    const j = await r.json();
    expect(j.error).toMatch(/Premium/);
    expect(j.soloEnlaces).toBe(true);
  });

  it("Premium: pausa → PUT /me/player/pause", async () => {
    mockFetch([
      { status: 200, json: { product: "premium" } }, // /me
      { status: 204 }, // /me/player/pause
    ]);
    const r = await POST(req(BASE_URL, { method: "POST", headers, body: JSON.stringify({ accion: { tipo: "pausar" } }) }));
    expect(r.status).toBe(200);
    expect((await r.json()).ok).toBe(true);
  });

  it("Premium: volumen 130 → se limita a 100", async () => {
    mockFetch([
      { status: 200, json: { product: "premium" } }, // /me
      { status: 204 }, // /me/player/volume
    ]);
    const r = await POST(req(BASE_URL, { method: "POST", headers, body: JSON.stringify({ accion: { tipo: "volumen", porcentaje: 130 } }) }));
    expect(r.status).toBe(200);
  });

  it("Premium: aparato inválido (404 de Spotify) devuelve 409 con mensaje", async () => {
    mockFetch([
      { status: 200, json: { product: "premium" } }, // /me
      { status: 404, json: { error: { message: "No active device" } } }, // /me/player
    ]);
    const r = await POST(req(BASE_URL, { method: "POST", headers, body: JSON.stringify({ accion: { tipo: "aparato", id: "x" } }) }));
    expect(r.status).toBe(409);
    expect((await r.json()).error).toMatch(/No hay un aparato/);
  });

  it("Premium: encolar URI inválida devuelve 403", async () => {
    mockFetch([{ status: 200, json: { product: "premium" } }]);
    const r = await POST(req(BASE_URL, { method: "POST", headers, body: JSON.stringify({ accion: { tipo: "encolar", uri: "http://malo" } }) }));
    expect(r.status).toBe(403);
    expect((await r.json()).error).toMatch(/válida/);
  });

  it("error de red devuelve 502", async () => {
    mockFetchError();
    const r = await POST(req(BASE_URL, { method: "POST", headers, body: JSON.stringify({ accion: { tipo: "pausar" } }) }));
    expect(r.status).toBe(502);
  });
});