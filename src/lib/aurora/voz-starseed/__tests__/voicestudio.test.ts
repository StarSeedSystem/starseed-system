/**
 * TESTS DEL CLIENTE DE VOICESTUDIO (Ola 1018V · Voz de Astraura + VoiceStudio: motores libres,
 * licencia por contexto, clonación con permiso e instantánea en cada neurona)
 * ─────────────────────────────────────────────────────────────────────────────
 */

import { afterEach, describe, expect, it, vi } from "vitest";

import { descubrir, voces, hablar, transcribir, type DescubrimientoResult, type HablarParams, type TranscribirParams } from "../voicestudio";

/** Mock de fetch que simula respuestas exitosas o errores. */
function crearFetchMock(
  respuestas: { url: string; status: number; ok: boolean; json?: unknown; body?: BodyInit; method?: string; statusText?: string; contentType?: string }[] = []
) {
  let llamadas: Array<{ url: RequestInfo | URL; init?: RequestInit }> = [];
  const fn = vi.fn(
    async (url: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      llamadas.push({ url, init });
      // If the signal is already aborted, reject with AbortError
      if (init?.signal && init.signal.aborted) {
        return Promise.reject({ name: "AbortError", message: "The operation was aborted." } as any);
      }
      const respuesta = respuestas.find(
        r => r.url === url.toString() && (!init?.method || init.method.toUpperCase() === (r.method || "GET"))
      );
      if (!respuesta) {
        return new Response("Not Found", { status: 404 });
      }
      if (!respuesta.ok) {
        return new Response(respuesta.body ?? "Error", {
          status: respuesta.status,
          statusText: respuesta.statusText ?? "Error",
        });
      }
      if (respuesta.json !== undefined) {
        return new Response(JSON.stringify(respuesta.json), {
          status: respuesta.status,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response(respuesta.body ?? "", {
        status: respuesta.status,
        headers: { "Content-Type": respuesta.contentType ?? "text/plain" },
      });
    }
  );
  return { fetch: fn as typeof fetch, llamadas };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("descubrir", () => {
  it("debe retornar vivo:true cuando el servicio responde correctamente", async () => {
    const { fetch } = crearFetchMock([
      {
        url: "http://127.0.0.1:3900/.well-known/voicestudio-speech",
        status: 200,
        ok: true,
        json: { vivo: true, version: "0.5.7", ofrece: ["voz", "transcripcion"] },
      },
    ]);
    const resultado = await descubrir(undefined, fetch);
    expect(resultado).toEqual({
      vivo: true,
      version: "0.5.7",
      ofrece: ["voz", "transcripcion"],
    });
  });

  it("debe retornar vivo:false con motivo cuando el servicio responde con error", async () => {
    const { fetch } = crearFetchMock([
      {
        url: "http://127.0.0.1:3900/.well-known/voicestudio-speech",
        status: 500,
        ok: false,
        body: "Internal Server Error",
        statusText: "Internal Server Error",
      },
    ]);
    const resultado = await descubrir(undefined, fetch);
    expect(resultado).toEqual({
      vivo: false,
      motivo: "HTTP 500: Internal Server Error",
    });
  });

  it("debe retornar vivo:false con motivo de timeout cuando supera los 800 ms", async () => {
    let reject: (reason: any) => void;
    const promise = new Promise((_resolve, _reject) => {
      reject = _reject;
    });
    const fetchMock = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
      if (init?.signal && init.signal.aborted) {
        reject({ name: "AbortError", message: "The operation was aborted." } as any);
        return promise;
      }
      if (init?.signal) {
        const handler = () => {
          reject({ name: "AbortError", message: "The operation was aborted." } as any);
        };
        init.signal.addEventListener("abort", handler);
      }
      return promise;
    });
    const resultado = await descubrir(undefined, fetchMock);
    expect(resultado).toEqual({
      vivo: false,
      motivo: "Timeout de conexión (800 ms)",
    });
  });

  it("debe retornar vivo:false con mensaje de error de red cuando falla el fetch", async () => {
    const fetchMock = vi.fn(async () => {
      throw new TypeError("Failed to fetch");
    });
    const resultado = await descubrir(undefined, fetchMock);
    expect(resultado).toEqual({
      vivo: false,
      motivo: "Error de red: no se pudo conectar al servicio",
    });
  });

  it("debe usar la base proporcionada por parámetro", async () => {
    const { fetch, llamadas } = crearFetchMock([
      {
        url: "https://mi-servidor.com/.well-known/voicestudio-speech",
        status: 200,
        ok: true,
        json: { vivo: true },
      },
    ]);
    await descubrir("https://mi-servidor.com", fetch);
    expect(llamadas).toHaveLength(1);
    expect(llamadas[0].url.toString()).toBe("https://mi-servidor.com/.well-known/voicestudio-speech");
  });
});

describe("voces", () => {
  it("debe retornar la lista de IDs de voz cuando el servicio responde correctamente", async () => {
    const { fetch } = crearFetchMock([
      {
        url: "http://127.0.0.1:3900/v1/audio/voices",
        status: 200,
        ok: true,
        json: {
          voices: [
            { id: "alloy", name: "Alloy" },
            { id: "echo", name: "Echo" },
            { id: "fable", name: "Fable" },
          ],
        },
      },
    ]);
    const resultado = await voces(undefined, undefined, fetch);
    expect(resultado).toEqual(["alloy", "echo", "fable"]);
  });

  it("debe lanzar un error cuando el servicio responde con error HTTP", async () => {
    const { fetch } = crearFetchMock([
      {
        url: "http://127.0.0.1:3900/v1/audio/voices",
        status: 401,
        ok: false,
        body: "Unauthorized",
        statusText: "Unauthorized",
      },
    ]);
    await expect(voces(undefined, undefined, fetch)).rejects.toThrow("Error 401: Unauthorized");
  });

  it("debe lanzar un error cuando la respuesta no tiene el formato esperado", async () => {
    const { fetch } = crearFetchMock([
      {
        url: "http://127.0.0.1:3900/v1/audio/voices",
        status: 200,
        ok: true,
        json: { mensaje: "No hay voces" },
      },
    ]);
    await expect(voces(undefined, undefined, fetch)).rejects.toThrow("Formato de respuesta inesperado");
  });

  it("debe lanzar un error de red cuando falla el fetch", async () => {
    const fetchMock = vi.fn(async () => {
      throw new TypeError("Failed to fetch");
    });
    await expect(voces(undefined, undefined, fetchMock)).rejects.toThrow("Error de red: no se pudo conectar al servicio");
  });

  it("debe lanzar error si base remota no tiene apiKey", async () => {
    const fetchMock = vi.fn(async () => {
      throw new TypeError("Failed to fetch");
    });
    await expect(voces("https://remoto.com", undefined, fetchMock)).rejects.toThrow("Se requiere API key para bases remotas");
  });

  it("debe enviar Authorization header cuando se proporciona apiKey", async () => {
    const { fetch, llamadas } = crearFetchMock([
      {
        url: "https://remoto.com/v1/audio/voices",
        status: 200,
        ok: true,
        json: { voices: [{ id: "voz1" }] },
      },
    ]);
    await voces("https://remoto.com", "mi-api-key", fetch);
    expect(llamadas[0].init?.headers).toEqual({ Accept: "application/json", Authorization: "Bearer mi-api-key" });
  });
});

describe("hablar", () => {
  const params: HablarParams = { texto: "Hola mundo", voz: "alloy", formato: "mp3" };

  it("debe retornar los bytes de audio cuando el servicio responde correctamente", async () => {
    const audioBytes = new Uint8Array([82, 73, 70, 70]); // "RIFF" en ASCII, inicio de un WAV
    const { fetch } = crearFetchMock([
      {
        url: "http://127.0.0.1:3900/v1/audio/speech",
        status: 200,
        ok: true,
        body: audioBytes,
        contentType: "audio/mpeg",
        method: "POST",
      },
    ]);
    const resultado = await hablar(undefined, params, undefined, fetch);
    expect(resultado).toEqual(audioBytes);
  });

  it("debe enviar el formato OpenAI-compatible (input, voice, response_format)", async () => {
    const { fetch, llamadas } = crearFetchMock([
      {
        url: "http://127.0.0.1:3900/v1/audio/speech",
        status: 200,
        ok: true,
        body: new Uint8Array([1, 2, 3]),
        contentType: "audio/mpeg",
        method: "POST",
      },
    ]);
    await hablar(undefined, params, undefined, fetch);
    const body = JSON.parse(llamadas[0].init?.body as string);
    expect(body).toEqual({ input: "Hola mundo", voice: "alloy", response_format: "mp3" });
  });

  it("debe lanzar un error cuando el servicio responde con error HTTP", async () => {
    const { fetch } = crearFetchMock([
      {
        url: "http://127.0.0.1:3900/v1/audio/speech",
        status: 400,
        ok: false,
        body: "Bad Request",
        statusText: "Bad Request",
        method: "POST",
      },
    ]);
    await expect(hablar(undefined, params, undefined, fetch)).rejects.toThrow("Error 400: Bad Request");
  });

  it("debe lanzar un error de red cuando falla el fetch", async () => {
    const fetchMock = vi.fn(async () => {
      throw new TypeError("Failed to fetch");
    });
    await expect(hablar(undefined, params, undefined, fetchMock)).rejects.toThrow("Error de red: no se pudo conectar al servicio");
  });

  it("debe lanzar error si base remota no tiene apiKey", async () => {
    const fetchMock = vi.fn(async () => {
      throw new TypeError("Failed to fetch");
    });
    await expect(hablar("https://remoto.com", params, undefined, fetchMock)).rejects.toThrow("Se requiere API key para bases remotas");
  });

  it("debe enviar Authorization header cuando se proporciona apiKey", async () => {
    const { fetch, llamadas } = crearFetchMock([
      {
        url: "https://remoto.com/v1/audio/speech",
        status: 200,
        ok: true,
        body: new Uint8Array([1, 2, 3]),
        contentType: "audio/mpeg",
        method: "POST",
      },
    ]);
    await hablar("https://remoto.com", params, "mi-api-key", fetch);
    expect(llamadas[0].init?.headers).toEqual({ "Content-Type": "application/json", Authorization: "Bearer mi-api-key" });
  });
});

describe("transcribir", () => {
  const params: TranscribirParams = { audio: new Uint8Array([82, 73, 70, 70]), idioma: "es" };

  it("debe retornar el texto transcrito cuando el servicio responde correctamente", async () => {
    const { fetch } = crearFetchMock([
      {
        url: "http://127.0.0.1:3900/v1/audio/transcriptions",
        status: 200,
        ok: true,
        json: { text: "Hola mundo" },
        method: "POST",
      },
    ]);
    const resultado = await transcribir(undefined, params, undefined, fetch);
    expect(resultado).toBe("Hola mundo");
  });

  it("debe enviar FormData con file y language", async () => {
    const { fetch, llamadas } = crearFetchMock([
      {
        url: "http://127.0.0.1:3900/v1/audio/transcriptions",
        status: 200,
        ok: true,
        json: { text: "Hola mundo" },
        method: "POST",
      },
    ]);
    await transcribir(undefined, params, undefined, fetch);
    expect(llamadas[0].init?.method).toBe("POST");
    expect(llamadas[0].init?.body).toBeInstanceOf(FormData);
  });

  it("debe lanzar un error cuando el servicio responde con error HTTP", async () => {
    const { fetch } = crearFetchMock([
      {
        url: "http://127.0.0.1:3900/v1/audio/transcriptions",
        status: 422,
        ok: false,
        body: "Unprocessable Entity",
        statusText: "Unprocessable Entity",
        method: "POST",
      },
    ]);
    await expect(transcribir(undefined, params, undefined, fetch)).rejects.toThrow("Error 422: Unprocessable Entity");
  });

  it("debe lanzar un error de red cuando falla el fetch", async () => {
    const fetchMock = vi.fn(async () => {
      throw new TypeError("Failed to fetch");
    });
    await expect(transcribir(undefined, params, undefined, fetchMock)).rejects.toThrow("Error de red: no se pudo conectar al servicio");
  });

  it("debe lanzar error si base remota no tiene apiKey", async () => {
    const fetchMock = vi.fn(async () => {
      throw new TypeError("Failed to fetch");
    });
    await expect(transcribir("https://remoto.com", params, undefined, fetchMock)).rejects.toThrow("Se requiere API key para bases remotas");
  });

  it("debe enviar Authorization header cuando se proporciona apiKey", async () => {
    const { fetch, llamadas } = crearFetchMock([
      {
        url: "https://remoto.com/v1/audio/transcriptions",
        status: 200,
        ok: true,
        json: { text: "Hola mundo" },
        method: "POST",
      },
    ]);
    await transcribir("https://remoto.com", params, "mi-api-key", fetch);
    expect(llamadas[0].init?.headers).toEqual({ Authorization: "Bearer mi-api-key" });
  });

  it("debe aceptar Blob como audio", async () => {
    const { fetch } = crearFetchMock([
      {
        url: "http://127.0.0.1:3900/v1/audio/transcriptions",
        status: 200,
        ok: true,
        json: { text: "Hola mundo" },
        method: "POST",
      },
    ]);
    const blobParams: TranscribirParams = { audio: new Blob([new Uint8Array([1, 2, 3])]), idioma: "es" };
    const resultado = await transcribir(undefined, blobParams, undefined, fetch);
    expect(resultado).toBe("Hola mundo");
  });
});