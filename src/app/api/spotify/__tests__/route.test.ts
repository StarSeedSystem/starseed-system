import { describe, expect, it, vi } from "vitest";
import { GET, POST } from "../route";

const MOCK_DEVICES = {
  devices: [
    { id: "dev1", name: "Salón", type: "Speaker", is_active: true, volume_percent: 50, is_restricted: false },
    { id: "dev2", name: "Coche", type: "Automobile", is_active: false, volume_percent: 30, is_restricted: true },
  ],
};

const MOCK_QUEUE = {
  currently_playing: { uri: "spotify:track:abc", name: "Track One", duration_ms: 180000, artists: [{ name: "Artist A" }] },
  queue: [
    { uri: "spotify:track:def", name: "Track Two", duration_ms: 200000, artists: [{ name: "Artist B" }] },
  ],
};

const MOCK_PROFILE_PREMIUM = { product: "premium" };
const MOCK_PROFILE_FREE = { product: "free" };

function makeRequest(url: string, options: RequestInit = {}): Request {
  return new Request(url, options);
}

function mockFetchResponses(responses: Map<string, Response>) {
  const originalFetch = global.fetch;
  // @ts-ignore
  global.fetch = vi.fn(async (url: string | URL, init?: RequestInit) => {
    const urlStr = url.toString();
    const baseUrl = urlStr.split("?")[0];
    for (const [pattern, response] of responses) {
      if (urlStr === pattern || baseUrl === pattern || urlStr.endsWith(pattern)) {
        return response.clone();
      }
    }
    return new Response(null, { status: 404 });
  });
  return () => {
    // @ts-ignore
    global.fetch = originalFetch;
  };
}

describe("GET /api/spotify?accion=autorizar", () => {
  it("devuelve URL de autorización con PKCE y sin client_secret", async () => {
    process.env.SPOTIFY_CLIENT_ID = "test-client-id";

    const req = makeRequest(
      "http://localhost/api/spotify?accion=autorizar&desafio=challenge123&estado=state123&redirect=https%3A%2F%2Fapp%2Fcallback"
    );
    const response = await GET(req);

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.url).toContain("https://accounts.spotify.com/authorize");
    expect(body.url).toContain("client_id=test-client-id");
    expect(body.url).toContain("code_challenge_method=S256");
    expect(body.url).toContain("code_challenge=challenge123");
    expect(body.url).toContain("state=state123");
    expect(body.url).toContain("redirect_uri=https%3A%2F%2Fapp%2Fcallback");
    expect(body.url).toContain("scope=user-read-playback-state+user-modify-playback-state+user-read-currently-playing");
    expect(body.url).not.toContain("client_secret");
  });

  it("devuelve 503 si falta SPOTIFY_CLIENT_ID", async () => {
    delete process.env.SPOTIFY_CLIENT_ID;

    const req = makeRequest(
      "http://localhost/api/spotify?accion=autorizar&desafio=challenge123&estado=state123&redirect=https%3A%2F%2Fapp%2Fcallback"
    );
    const response = await GET(req);

    expect(response.status).toBe(503);
    const body = await response.json();
    expect(body.error).toContain("Spotify no está configurado");
  });

  it("devuelve 400 si faltan parámetros requeridos", async () => {
    process.env.SPOTIFY_CLIENT_ID = "test-client-id";

    const req = makeRequest("http://localhost/api/spotify?accion=autorizar");
    const response = await GET(req);

    expect(response.status).toBe(400);
    const body = await response.json();
    expect(body.error).toContain("Faltan datos");
  });
});

describe("GET /api/spotify?accion=estado", () => {
  it("devuelve 401 sin token de autorización", async () => {
    const req = makeRequest("http://localhost/api/spotify?accion=estado");
    const response = await GET(req);

    expect(response.status).toBe(401);
    const body = await response.json();
    expect(body.error).toContain("Inicia sesión en Spotify");
  });

  it("devuelve estado completo para usuario Premium", async () => {
    const restoreFetch = mockFetchResponses(
      new Map([
        ["https://api.spotify.com/v1/me", new Response(JSON.stringify(MOCK_PROFILE_PREMIUM), { status: 200, headers: { "Content-Type": "application/json" } })],
        ["https://api.spotify.com/v1/me/player/devices", new Response(JSON.stringify(MOCK_DEVICES), { status: 200, headers: { "Content-Type": "application/json" } })],
        ["https://api.spotify.com/v1/me/player/queue", new Response(JSON.stringify(MOCK_QUEUE), { status: 200, headers: { "Content-Type": "application/json" } })],
      ])
    );

    const req = makeRequest("http://localhost/api/spotify?accion=estado&neurona=test-neurona", {
      headers: { Authorization: "Bearer test-token" },
    });
    const response = await GET(req);

    restoreFetch();

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.premium).toBe(true);
    expect(body.aparatos).toHaveLength(1);
    expect(body.aparatos[0].id).toBe("dev1");
    expect(body.cola.sonando?.nombre).toBe("Track One");
    expect(body.cola.siguientes).toHaveLength(1);
    expect(body.fuentes).toHaveLength(2);
    expect(body.fuentes[0].tipo).toBe("app");
    expect(body.fuentes[0].aportadaPor).toBe("test-neurona");
    expect(body.aviso).toBeUndefined();
    expect(body.enlaces).toBeUndefined();
  });

  it("devuelve estado con aviso y enlaces para usuario sin Premium", async () => {
    const restoreFetch = mockFetchResponses(
      new Map([
        ["https://api.spotify.com/v1/me", new Response(JSON.stringify(MOCK_PROFILE_FREE), { status: 200, headers: { "Content-Type": "application/json" } })],
        ["https://api.spotify.com/v1/me/player/devices", new Response(JSON.stringify(MOCK_DEVICES), { status: 200, headers: { "Content-Type": "application/json" } })],
        ["https://api.spotify.com/v1/me/player/queue", new Response(JSON.stringify(MOCK_QUEUE), { status: 200, headers: { "Content-Type": "application/json" } })],
      ])
    );

    const req = makeRequest("http://localhost/api/spotify?accion=estado", {
      headers: { Authorization: "Bearer test-token" },
    });
    const response = await GET(req);

    restoreFetch();

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.premium).toBe(false);
    expect(body.aviso).toContain("Premium");
    expect(body.enlaces).toBeDefined();
    expect(body.enlaces).toHaveLength(2);
    expect(body.enlaces[0]).toEqual({ uri: "spotify:track:abc", url: "https://open.spotify.com/track/abc" });
  });

  it("devuelve 401 si el token de Spotify caducó", async () => {
    const restoreFetch = mockFetchResponses(
      new Map([
        ["/me", new Response(null, { status: 401 })],
      ])
    );

    const req = makeRequest("http://localhost/api/spotify?accion=estado", {
      headers: { Authorization: "Bearer expired-token" },
    });
    const response = await GET(req);

    restoreFetch();

    expect(response.status).toBe(401);
    const body = await response.json();
    expect(body.error).toContain("caducó");
  });
});

describe("POST /api/spotify", () => {
  it("devuelve 401 sin token de autorización", async () => {
    const req = makeRequest("http://localhost/api/spotify", {
      method: "POST",
      body: JSON.stringify({ accion: { tipo: "pausar" } }),
    });
    const response = await POST(req);

    expect(response.status).toBe(401);
    const body = await response.json();
    expect(body.error).toContain("Inicia sesión en Spotify");
  });

  it("devuelve 400 si falta la acción", async () => {
    const req = makeRequest("http://localhost/api/spotify", {
      method: "POST",
      headers: { Authorization: "Bearer test-token" },
      body: JSON.stringify({}),
    });
    const response = await POST(req);

    expect(response.status).toBe(400);
    const body = await response.json();
    expect(body.error).toContain("Falta la acción");
  });

  it("devuelve 403 para usuario sin Premium", async () => {
    const restoreFetch = mockFetchResponses(
      new Map([
        ["https://api.spotify.com/v1/me", new Response(JSON.stringify(MOCK_PROFILE_FREE), { status: 200, headers: { "Content-Type": "application/json" } })],
      ])
    );

    const req = makeRequest("http://localhost/api/spotify", {
      method: "POST",
      headers: { Authorization: "Bearer test-token", "Content-Type": "application/json" },
      body: JSON.stringify({ accion: { tipo: "pausar" } }),
    });
    const response = await POST(req);

    restoreFetch();

    expect(response.status).toBe(403);
    const body = await response.json();
    expect(body.error).toContain("Premium");
    expect(body.soloEnlaces).toBe(true);
  });

  it("ejecuta acción de pausa para usuario Premium", async () => {
    const restoreFetch = mockFetchResponses(
      new Map([
        ["https://api.spotify.com/v1/me", new Response(JSON.stringify(MOCK_PROFILE_PREMIUM), { status: 200, headers: { "Content-Type": "application/json" } })],
        ["https://api.spotify.com/v1/me/player/pause", new Response(null, { status: 204 })],
      ])
    );

    const req = makeRequest("http://localhost/api/spotify", {
      method: "POST",
      headers: { Authorization: "Bearer test-token", "Content-Type": "application/json" },
      body: JSON.stringify({ accion: { tipo: "pausar" } }),
    });
    const response = await POST(req);

    restoreFetch();

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.ok).toBe(true);
  });

  it("ejecuta acción de volumen para usuario Premium", async () => {
    const restoreFetch = mockFetchResponses(
      new Map([
        ["https://api.spotify.com/v1/me", new Response(JSON.stringify(MOCK_PROFILE_PREMIUM), { status: 200, headers: { "Content-Type": "application/json" } })],
        ["https://api.spotify.com/v1/me/player/volume", new Response(null, { status: 204 })],
      ])
    );

    const req = makeRequest("http://localhost/api/spotify", {
      method: "POST",
      headers: { Authorization: "Bearer test-token", "Content-Type": "application/json" },
      body: JSON.stringify({ accion: { tipo: "volumen", porcentaje: 75 } }),
    });
    const response = await POST(req);

    restoreFetch();

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.ok).toBe(true);
  });

  it("ejecuta cambio de aparato para usuario Premium", async () => {
    const restoreFetch = mockFetchResponses(
      new Map([
        ["https://api.spotify.com/v1/me", new Response(JSON.stringify(MOCK_PROFILE_PREMIUM), { status: 200, headers: { "Content-Type": "application/json" } })],
        ["https://api.spotify.com/v1/me/player", new Response(null, { status: 204 })],
      ])
    );

    const req = makeRequest("http://localhost/api/spotify", {
      method: "POST",
      headers: { Authorization: "Bearer test-token", "Content-Type": "application/json" },
      body: JSON.stringify({ accion: { tipo: "aparato", id: "dev1" } }),
    });
    const response = await POST(req);

    restoreFetch();

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.ok).toBe(true);
  });

  it("ejecuta encolar pista para usuario Premium", async () => {
    const restoreFetch = mockFetchResponses(
      new Map([
        ["https://api.spotify.com/v1/me", new Response(JSON.stringify(MOCK_PROFILE_PREMIUM), { status: 200, headers: { "Content-Type": "application/json" } })],
        ["https://api.spotify.com/v1/me/player/queue", new Response(null, { status: 204 })],
      ])
    );

    const req = makeRequest("http://localhost/api/spotify", {
      method: "POST",
      headers: { Authorization: "Bearer test-token", "Content-Type": "application/json" },
      body: JSON.stringify({ accion: { tipo: "encolar", uri: "spotify:track:xyz" } }),
    });
    const response = await POST(req);

    restoreFetch();

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.ok).toBe(true);
  });

  it("rechaza URI inválida al encolar", async () => {
    const restoreFetch = mockFetchResponses(
      new Map([
        ["https://api.spotify.com/v1/me", new Response(JSON.stringify(MOCK_PROFILE_PREMIUM), { status: 200, headers: { "Content-Type": "application/json" } })],
      ])
    );

    const req = makeRequest("http://localhost/api/spotify", {
      method: "POST",
      headers: { Authorization: "Bearer test-token", "Content-Type": "application/json" },
      body: JSON.stringify({ accion: { tipo: "encolar", uri: "http://invalid" } }),
    });
    const response = await POST(req);

    restoreFetch();

    expect(response.status).toBe(403);
    const body = await response.json();
    expect(body.error).toContain("no válida");
  });

  it("devuelve 502 si la API de Spotify falla", async () => {
    const restoreFetch = mockFetchResponses(
      new Map([
        ["https://api.spotify.com/v1/me", new Response(JSON.stringify(MOCK_PROFILE_PREMIUM), { status: 200, headers: { "Content-Type": "application/json" } })],
        ["https://api.spotify.com/v1/me/player/pause", new Response(null, { status: 500 })],
      ])
    );

    const req = makeRequest("http://localhost/api/spotify", {
      method: "POST",
      headers: { Authorization: "Bearer test-token", "Content-Type": "application/json" },
      body: JSON.stringify({ accion: { tipo: "pausar" } }),
    });
    const response = await POST(req);

    restoreFetch();

    expect(response.status).toBe(502);
    const body = await response.json();
    expect(body.ok).toBe(false);
  });
});