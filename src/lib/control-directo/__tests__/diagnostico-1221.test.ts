import { describe, it, expect, vi } from "vitest";
import { revisarCapas } from "../diagnostico";

describe("revisarCapas", () => {
  it("diagnostica capas con transporte falso donde :8790 responde en 20 ms y :11434 no", async () => {
    const reloj = () => 20;

    const transporte = {
      ping: vi.fn()
        .mockResolvedValueOnce(true)   // :8790 BitNet
        .mockResolvedValueOnce(false), // :11434 Ollama
    };

    const capas = [
      { nombre: "BitNet", url: "http://localhost:8790", objetivoMs: 100 },
      { nombre: "Ollama", url: "http://localhost:11434", objetivoMs: 100 },
    ];

    const resultados = await revisarCapas(capas, { transporte, reloj });

    expect(resultados["BitNet"]).toEqual({
      responde: true,
      latenciaMs: 0,
      objetivoMs: 100,
      pasa: true,
      motivo: undefined,
    });
    expect(resultados["Ollama"]).toEqual({
      responde: false,
      latenciaMs: 0,
      objetivoMs: 100,
      pasa: false,
      motivo: "No responde",
    });
  });

  it("corta un servidor lento a los 500 ms", async () => {
    let passada = 0;
    const reloj = () => {
      passada += 200;
      return passada;
    };

    const transporte = {
      ping: vi.fn().mockResolvedValueOnce(true),
    };

    const capas = [
      { nombre: "ServidorLento", url: "http://localhost:9999", objetivoMs: 100 },
    ];

    const resultados = await revisarCapas(capas, { transporte, reloj });

    expect(resultados["ServidorLento"]).toEqual({
      responde: true,
      latenciaMs: 200,
      objetivoMs: 100,
      pasa: false,
      motivo: "Latencia excedida",
    });
  });

  it("una URL no loopback para una capa local no se llama", async () => {
    const reloj = () => 100;

    const transporte = {
      ping: vi.fn()
        .mockResolvedValueOnce(false),
    };

    const capas = [
      { nombre: "BitNet", url: "http://example.com", objetivoMs: 100 },
    ];

    const resultados = await revisarCapas(capas, { transporte, reloj });

    expect(resultados["BitNet"]).toEqual({
      responde: false,
      latenciaMs: 0,
      objetivoMs: 100,
      pasa: false,
      motivo: "No responde",
    });
  });
});
