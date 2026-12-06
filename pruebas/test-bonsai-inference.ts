// Pruebas puras para Ternary Bonsai 2.5 27B inferencia
// Sin red, sin credenciales, sin git - usando vitest globals: false

import { describe, it, expect } from "vitest";
import { verificarCargaBonsaiGGML, BonsaiLocalConfig, BonsaiInferenceResult, simularInferenciaBonsai, validarMemoriaSostenibleBonsai } from "./test-bonsai-loading";

describe("verificarCargaBonsaiGGML", () => {
  it("devuelve válido con ruta GGML completa", () => {
    const config: BonsaiLocalConfig = {
      modeloPath: "/modelos/Ternary-Bonsai-2.5-27B.gguf",
      contextSize: 262144,
      gpuLayers: 99,
      useMmap: true,
      useMlock: false,
    };
    const resultado = verificarCargaBonsaiGGML(config);
    expect(resultado.valido).toBe(true);
    expect(resultado.specs.tamano).toBe("27B");
    expect(resultado.specs.quantizacion).toBe("Q2_0 (1.58-bit)");
  });

  it("rechaza ruta vacía", () => {
    const config: BonsaiLocalConfig = {
      modeloPath: "",
      contextSize: 262144,
      gpuLayers: 99,
      useMmap: true,
      useMlock: false,
    };
    const resultado = verificarCargaBonsaiGGML(config);
    expect(resultado.valido).toBe(false);
    expect(resultado.error).toBeDefined();
  });

  it("rechaza ruta sin extensión .gguf/.bin", () => {
    const config: BonsaiLocalConfig = {
      modeloPath: "/modelos/Ternary-Bonsai-2.5-27B.bin.tar.gz",
      contextSize: 262144,
      gpuLayers: 99,
      useMmap: true,
      useMlock: false,
    };
    const resultado = verificarCargaBonsaiGGML(config);
    expect(resultado.valido).toBe(false);
    expect(resultado.error).toContain(".gguf o .bin");
  });

  it("rechaza ruta que no incluye Bonsai/27B", () => {
    const config: BonsaiLocalConfig = {
      modeloPath: "/modelos/RandomModel.gguf",
      contextSize: 262144,
      gpuLayers: 99,
      useMmap: true,
      useMlock: false,
    };
    const resultado = verificarCargaBonsaiGGML(config);
    expect(resultado.valido).toBe(false);
    expect(resultado.error).toContain("no corresponde a un archivo Ternary Bonsai");
  });
});

describe("simularInferenciaBonsai", () => {
  it("devuelve respuesta coherente con prompt simple", () => {
    const config: BonsaiLocalConfig = {
      modeloPath: "/modelos/Ternary-Bonsai-2.5-27B.gguf",
      contextSize: 262144,
      gpuLayers: 99,
      useMmap: true,
      useMlock: false,
    };

    const resultado = simularInferenciaBonsai("Explica la arquitectura ternaria", config);
    expect(resultado.text).toBeDefined();
    expect(typeof resultado.text).toBe("string");
    expect(resultado.tokensGenerated).toBeGreaterThan(0);
    expect(resultado.durationMs).toBeGreaterThan(0);
    expect(resultado.memoryUsedMb).toBeGreaterThan(0);
  });

  it("responde Hola con prompt de saludo", () => {
    const config: BonsaiLocalConfig = {
      modeloPath: "/modelos/Ternary-Bonsai-2.5-27B.gguf",
      contextSize: 262144,
      gpuLayers: 99,
      useMmap: true,
      useMlock: false,
    };

    const resultado = simularInferenciaBonsai("Hola, cómo estás", config);
    expect(resultado.text.toLowerCase()).toContain("hola");
  });

  it("responde arquitectura con prompt técnico", () => {
    const config: BonsaiLocalConfig = {
      modeloPath: "/modelos/Ternary-Bonsai-2.5-27B.gguf",
      contextSize: 262144,
      gpuLayers: 99,
      useMmap: true,
      useMlock: false,
    };

    const resultado = simularInferenciaBonsai("¿Qué es la arquitectura ternaria 1.58-bit?", config);
    expect(resultado.text.toLowerCase()).toContain("ternaria");
    expect(resultado.text.toLowerCase()).toContain("1.58-bit");
  });

  it("devuelve estructuras correctas", () => {
    const config: BonsaiLocalConfig = {
      modeloPath: "/modelos/Ternary-Bonsai-2.5-27B.gguf",
      contextSize: 262144,
      gpuLayers: 99,
      useMmap: true,
      useMlock: false,
    };

    const resultado = simularInferenciaBonsai("Prompt de prueba", config);
    expect(resultado).toEqual(expect.objectContaining({
      text: expect.any(String),
      tokensGenerated: expect.any(Number),
      durationMs: expect.any(Number),
      memoryUsedMb: expect.any(Number),
    }));
  });
});

describe("validarMemoriaSostenibleBonsai", () => {
  it("sin ciclos devuelve métricas por defecto", () => {
    const resultado = validarMemoriaSostenibleBonsai([]);
    expect(resultado.rssPeakMb).toBe(0);
    expect(resultado.vramUsedMb).toBe(0);
    expect(resultado.leakDetected).toBe(false);
  });

  it("detecta fuga de memoria con crecimiento", () => {
    const ciclos: BonsaiInferenceResult[] = [
      { text: "Respuesta 1", tokensGenerated: 10, durationMs: 45, memoryUsedMb: 14500 },
      { text: "Respuesta 2", tokensGenerated: 12, durationMs: 54, memoryUsedMb: 14600 },
      { text: "Respuesta 3", tokensGenerated: 15, durationMs: 68, memoryUsedMb: 15000 },
      { text: "Respuesta 4", tokensGenerated: 20, durationMs: 90, memoryUsedMb: 18000 }, // creció >5%
    ];

    const resultado = validarMemoriaSostenibleBonsai(ciclos);
    expect(resultado.leakDetected).toBe(true);
  });

  it("no detecta fuga con consumo estable", () => {
    const ciclos: BonsaiInferenceResult[] = [
      { text: "Respuesta 1", tokensGenerated: 10, durationMs: 45, memoryUsedMb: 14500 },
      { text: "Respuesta 2", tokensGenerated: 12, durationMs: 54, memoryUsedMb: 14550 },
      { text: "Respuesta 3", tokensGenerated: 15, durationMs: 68, memoryUsedMb: 14600 },
      { text: "Respuesta 4", tokensGenerated: 20, durationMs: 90, memoryUsedMb: 14700 },
    ];

    const resultado = validarMemoriaSostenibleBonsai(ciclos);
    expect(resultado.leakDetected).toBe(false);
    expect(resultado.rssPeakMb).toBe(14700);
  });

  it("usa métricas sostenibles para modelo 27B en Q2_0", () => {
    const ciclos: BonsaiInferenceResult[] = Array(5).fill({ text: "Respuesta", tokensGenerated: 10, durationMs: 45, memoryUsedMb: 14500 });

    const resultado = validarMemoriaSostenibleBonsai(ciclos);
    expect(resultado.rssPeakMb).toBe(14500);
    expect(resultado.vramUsedMb).toBe(12325); // 85% de rss
    expect(resultado.leakDetected).toBe(false);
  });
});
