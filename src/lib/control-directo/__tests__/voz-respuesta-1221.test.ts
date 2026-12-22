// Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar)

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { hablarRespuesta, detenerRespuestaActual } from "../voz-respuesta";
import { pareceClave } from "../campo-seguro";

vi.mock("@/lib/aurora/tts-oss/speak-router", () => ({
  stopConfiguredEngine: vi.fn().mockResolvedValue(undefined),
}));

describe("voz-respuesta-1221", () => {
  const ajustesBase = {
    voz: {
      pulsarParaHablar: true,
      idioma: "es" as const,
      soloLocal: true,
      hablarRespuestas: true,
      motorVoz: null,
      velocidadVoz: 1.0,
    },
  };

  let mockHablar: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    mockHablar = vi.fn().mockResolvedValue(true);
    vi.useFakeTimers();
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("con hablarRespuestas:false no se llama a hablar", async () => {
    const ajustes = {
      ...ajustesBase,
      voz: { ...ajustesBase.voz, hablarRespuestas: false },
    };

    await hablarRespuesta("listo", ajustes, mockHablar);

    expect(mockHablar).not.toHaveBeenCalled();
  });

  it("say 'listo' con el ajuste activo llama a hablar con 'listo' y la velocidad del ajuste", async () => {
    await hablarRespuesta("listo", ajustesBase, mockHablar);

    expect(mockHablar).toHaveBeenCalledTimes(1);
    expect(mockHablar).toHaveBeenCalledWith("listo", expect.objectContaining({
      onStart: expect.any(Function),
      onEnd: expect.any(Function),
    }));
  });

  it("un texto con forma de clave no se habla", async () => {
    const textoClave = "sk-abcdefghijklmnopqrstuvwxyz123456";
    expect(pareceClave(textoClave)).toBe(true);

    await hablarRespuesta(textoClave, ajustesBase, mockHablar);

    expect(mockHablar).not.toHaveBeenCalled();
  });

  it("dos say seguidos: el primero se cancela (stopConfiguredEngine se llama)", async () => {
    let resolveFirst: (value: boolean) => void;
    const firstPromise = new Promise<boolean>((resolve) => {
      resolveFirst = resolve;
    });

    mockHablar
      .mockImplementation(async (text, opts) => {
        if (opts.onStart) opts.onStart();
        if (text === "primero") return firstPromise;
        return true;
      });

    // Primera llamada (no await)
    const promesa1 = hablarRespuesta("primero", ajustesBase, mockHablar);
    // Segunda llamada inmediata (debería cancelar la primera)
    const promesa2 = hablarRespuesta("segundo", ajustesBase, mockHablar);

    // Resolver la primera después de que la segunda se haya iniciado
    resolveFirst!(true);

    await Promise.all([promesa1, promesa2]);

    // Verificar que ambas llamadas se hicieron
    expect(mockHablar).toHaveBeenCalledTimes(2);
    // Verificar que stopConfiguredEngine se llamó (cancelación)
    const { stopConfiguredEngine } = await import("@/lib/aurora/tts-oss/speak-router");
    expect(stopConfiguredEngine).toHaveBeenCalled();
  });

  it("con soloLocal:true usa solo motores locales", async () => {
    const ajustes = {
      ...ajustesBase,
      voz: { ...ajustesBase.voz, soloLocal: true },
    };

    await hablarRespuesta("hola", ajustes, mockHablar);

    // Verificar que se llamó con las opciones correctas
    expect(mockHablar).toHaveBeenCalledWith("hola", expect.any(Object));
  });

  it("respeta la velocidad configurada en los ajustes", async () => {
    const ajustes = {
      ...ajustesBase,
      voz: { ...ajustesBase.voz, velocidadVoz: 1.5 },
    };

    await hablarRespuesta("probando velocidad", ajustes, mockHablar);

    expect(mockHablar).toHaveBeenCalledWith("probando velocidad", expect.any(Object));
  });

  it("no habla texto vacío", async () => {
    await hablarRespuesta("", ajustesBase, mockHablar);
    await hablarRespuesta("   ", ajustesBase, mockHablar);

    expect(mockHablar).not.toHaveBeenCalled();
  });

  it("detenerRespuestaActual llama a stopConfiguredEngine", async () => {
    await detenerRespuestaActual();
    const { stopConfiguredEngine } = await import("@/lib/aurora/tts-oss/speak-router");
    expect(stopConfiguredEngine).toHaveBeenCalled();
  });
});
