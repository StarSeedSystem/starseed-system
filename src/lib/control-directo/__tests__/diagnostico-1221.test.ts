import { describe, it, expect, vi } from "vitest";
import { revisarCapas } from "../diagnostico";

describe("revisarCapas", () => {
  it("diagnostica capas con transporte falso", async () => {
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

    // latenciaMs = reloj() - inicio = 20 - 20 = 0 cuando reloj es constante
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
});
