import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  POCKET_ATTRIBUTION,
  POCKET_NO_SERVER,
  pocketAvailable,
  pocketSpeak,
  pocketSupportsLanguage,
  stopPocket,
} from "../pocket";

const fetchMock = vi.fn();
let autoEnd = true;

class FakeAudio {
  onended: (() => void) | null = null;
  onerror: (() => void) | null = null;
  pause = vi.fn();
  play = vi.fn(async () => {
    if (autoEnd) queueMicrotask(() => this.onended?.());
  });
}

beforeEach(() => {
  autoEnd = true;
  fetchMock.mockReset().mockResolvedValue(new Response(new Blob(["wav"])));
  vi.stubGlobal("fetch", fetchMock);
  vi.stubGlobal("Audio", FakeAudio);
  URL.createObjectURL = vi.fn(() => "blob:voz");
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => vi.unstubAllGlobals());

describe("pocket-tts", () => {
  it("declara idiomas y atribución", () => {
    expect(pocketSupportsLanguage("es-ES")).toBe(true);
    expect(pocketSupportsLanguage("ja")).toBe(false);
    expect(POCKET_ATTRIBUTION).toMatch(/Kyutai.*CC-BY-4\.0/);
  });

  it("solo está disponible si /health dice healthy", async () => {
    fetchMock.mockResolvedValueOnce(new Response('{"status":"healthy"}'));
    expect(await pocketAvailable("http://nodo:8000/")).toBe(true);
    expect(fetchMock.mock.calls[0][0]).toBe("http://nodo:8000/health");
    fetchMock.mockRejectedValueOnce(new TypeError("sin red"));
    expect(await pocketAvailable()).toBe(false);
  });

  it("habla en español con una voz predefinida y sin enviar audio de referencia", async () => {
    const onStart = vi.fn();
    const onEnd = vi.fn();
    expect(await pocketSpeak(" Hola ", { onStart, onEnd })).not.toBeNull();
    const form = fetchMock.mock.calls[0][1].body as FormData;
    expect([...form.entries()]).toEqual([["text", "Hola"], ["voice_url", "lola"]]);
    expect(onStart).toHaveBeenCalledOnce();
    expect(onEnd).toHaveBeenCalledOnce();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:voz");
  });

  it("no pide nada para un idioma que no admite o un texto vacío", async () => {
    const onError = vi.fn();
    expect(await pocketSpeak("こんにちは", { lang: "ja", onError })).toBeNull();
    expect(await pocketSpeak("   ")).toBeNull();
    expect(onError).toHaveBeenCalledOnce();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("explica qué hacer si no hay servidor, sin lanzar", async () => {
    fetchMock.mockRejectedValue(new TypeError("sin red"));
    const onError = vi.fn();
    expect(await pocketSpeak("Hola", { onError })).toBeNull();
    expect(onError).toHaveBeenCalledWith(POCKET_NO_SERVER);
  });

  it("parar corta la reproducción y resuelve", async () => {
    autoEnd = false;
    const onStart = vi.fn();
    const onError = vi.fn();
    const pending = pocketSpeak("Hola", { onStart, onError });
    await vi.waitFor(() => expect(onStart).toHaveBeenCalled());
    stopPocket();
    expect(await pending).toBeNull();
    expect(onError).not.toHaveBeenCalled();
  });
});
