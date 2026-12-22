import { describe, it, expect } from "vitest";
import { arreglosPara } from "../diagnostico-arreglos";
import type { ResultadoDiagnostico } from "../diagnostico";

describe("arreglosPara", () => {
  const bitnetOk: ResultadoDiagnostico = {
    responde: true,
    latenciaMs: 20,
    objetivoMs: 100,
    pasa: true,
  };

  const bitnetCaido: ResultadoDiagnostico = {
    responde: false,
    latenciaMs: 0,
    objetivoMs: 100,
    pasa: false,
    motivo: "No responde",
  };

  const ollamaCaido: ResultadoDiagnostico = {
    responde: false,
    latenciaMs: 0,
    objetivoMs: 100,
    pasa: false,
    motivo: "No responde",
  };

  const layaCaido: ResultadoDiagnostico = {
    responde: false,
    latenciaMs: 0,
    objetivoMs: 100,
    pasa: false,
    motivo: "No responde",
  };

  it("BitNet caído → arreglo con la ficha de BitNet (bitnet-b1.58)", () => {
    const revision = {
      BitNet: bitnetCaido,
      Ollama: ollamaCaido,
      Laya: layaCaido,
    };

    const arreglos = arreglosPara(revision);

    expect(arreglos.length).toBeGreaterThan(0);
    const bitnetArreglo = arreglos.find((a) => a.idPaquete === "bitnet-b1.58");
    expect(bitnetArreglo).toBeDefined();
    expect(bitnetArreglo!.accion).toContain("BitNet");
    expect(bitnetArreglo!.accion).toContain("Librería");
    // BitNet bloquea el control directo → debe ir primero
    expect(arreglos[0].idPaquete).toBe("bitnet-b1.58");
  });

  it("todo bien → lista vacía", () => {
    const revision = {
      BitNet: bitnetOk,
      Ollama: { ...bitnetOk, nombre: "Ollama" },
      Laya: { ...bitnetOk, nombre: "Laya" },
    };

    const arreglos = arreglosPara(revision);

    expect(arreglos).toEqual([]);
  });

  it("orden estable: primero lo que bloquea el control directo", () => {
    const revision = {
      BitNet: bitnetCaido,
      Ollama: ollamaCaido,
      Laya: layaCaido,
    };

    const arreglos1 = arreglosPara(revision);
    const arreglos2 = arreglosPara(revision);

    // Mismo orden en dos llamadas
    expect(arreglos1.map((a) => a.idPaquete)).toEqual(arreglos2.map((a) => a.idPaquete));
    // BitNet es lo que bloquea el control directo → primero
    expect(arreglos1[0].idPaquete).toBe("bitnet-b1.58");
  });

  it("solo devuelve arreglos para capas que fallan", () => {
    const revision = {
      BitNet: bitnetOk,
      Ollama: ollamaCaido,
      Laya: bitnetOk,
    };

    const arreglos = arreglosPara(revision);

    expect(arreglos.length).toBe(1);
    expect(arreglos[0].idPaquete).toBe("ai-ollama-local"); // Ollama package ID en la Librería
  });
});
