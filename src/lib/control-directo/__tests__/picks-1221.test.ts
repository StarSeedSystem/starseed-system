/**
 * picksDesdeBanco · FF-PRV-22..23 · modelo elegido por capa desde el banco.
 * Vectores de test derivados de test_catalog_tested_metadata.py (Freefall).
 * Sin red: entradas sintéticas, deterministas.
 */
import { describe, it, expect } from "vitest";
import { picksDesdeBanco } from "../planificador";

describe("picksDesdeBanco · FF-PRV-22..23", () => {
  const resultados1: readonly {
    neurona: string;
    modelo: string;
    p95Ms: number;
  }[] = [
    { neurona: "neuronaA", modelo: "ollama:qwen3-vl:4b-instruct", p95Ms: 120 },
    { neurona: "neuronaA", modelo: "openrouter:anthropic/claude-haiku-5.5", p95Ms: 80 },
  ];

  const catalogo1: readonly {
    neurona: string;
    objetivoMs: number;
    modelosInseguros?: readonly string[];
  }[] = [
    { neurona: "neuronaA", objetivoMs: 100, modelosInseguros: [] },
  ];

  it("con dos modelos que pasan, gana el de menor p95", () => {
    const pick = picksDesdeBanco(resultados1, catalogo1);
    expect(pick).not.toBeNull();
    expect(pick?.modelo).toBe("openrouter:anthropic/claude-haiku-5.5");
    expect(pick?.p95Ms).toBe(80);
  });

  it("uno que no pasa el objetivo no se elige aunque sea el único", () => {
    const resultados2: readonly {
      neurona: string;
      modelo: string;
      p95Ms: number;
    }[] = [
      { neurona: "neuronaB", modelo: "ollama:qwen3-vl:4b-instruct", p95Ms: 200 },
    ];
    const catalogo2: readonly {
      neurona: string;
      objetivoMs: number;
    }[] = [
      { neurona: "neuronaB", objetivoMs: 100 },
    ];
    const pick = picksDesdeBanco(resultados2, catalogo2);
    expect(pick).toBeNull();
  });

  it("los picks llevan la neurona y la fecha", () => {
    const resultados3: readonly {
      neurona: string;
      modelo: string;
      p95Ms: number;
    }[] = [
      { neurona: "neuronaC", modelo: "ollama:qwen3-vl:4b-instruct", p95Ms: 90 },
    ];
    const catalogo3: readonly {
      neurona: string;
      objetivoMs: number;
    }[] = [
      { neurona: "neuronaC", objetivoMs: 100 },
    ];
    const pick = picksDesdeBanco(resultados3, catalogo3);
    expect(pick).not.toBeNull();
    expect(pick?.neurona).toBe("neuronaC");
    expect(pick?.fecha).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });
});
