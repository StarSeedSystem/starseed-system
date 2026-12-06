// Pruebas puras para Ternary Bonsai 2.5 27B manejo de memoria
// Sin red, sin credenciales, sin git - usando vitest globals: false

import { describe, it, expect } from "vitest";
import {
  calcularMemoriaBaseline,
  simularSnapshotsMemoria,
  evaluarSostenibilidadMemoria,
  validarMemoriaDisponible,
  BonsaiMemoryConfig,
  MemorySnapshot,
} from "./test-bonsai-memory";

describe("calcularMemoriaBaseline", () => {
  it("calcula baseline correcto para 27B Q2_0", () => {
    const config: BonsaiMemoryConfig = {
      modeloSize: "27B",
      quantizacion: "Q2_0",
      gpuLayers: 99,
      contextSize: 262144,
    };
    const baseline = calcularMemoriaBaseline(config);
    expect(baseline).toBeGreaterThan(14000);
    expect(baseline).toBeLessThan(16000);
  });

  it("calcula baseline correcto para 8B Q2_0", () => {
    const config: BonsaiMemoryConfig = {
      modeloSize: "8B",
      quantizacion: "Q2_0",
      gpuLayers: 99,
      contextSize: 65536,
    };
    const baseline = calcularMemoriaBaseline(config);
    expect(baseline).toBeGreaterThan(5000);
    expect(baseline).toBeLessThan(6000);
  });

  it("calcula baseline correcto para 4B Q2_0", () => {
    const config: BonsaiMemoryConfig = {
      modeloSize: "4B",
      quantizacion: "Q2_0",
      gpuLayers: 99,
      contextSize: 65536,
    };
    const baseline = calcularMemoriaBaseline(config);
    expect(baseline).toBeGreaterThan(2500);
    expect(baseline).toBeLessThan(3500);
  });

  it("calcula baseline correcto para 1.7B Q2_0", () => {
    const config: BonsaiMemoryConfig = {
      modeloSize: "1.7B",
      quantizacion: "Q2_0",
      gpuLayers: 99,
      contextSize: 32768,
    };
    const baseline = calcularMemoriaBaseline(config);
    expect(baseline).toBeGreaterThan(1000);
    expect(baseline).toBeLessThan(1500);
  });

  it("Q1_0 usa menos memoria que Q2_0", () => {
    const config27bQ2: BonsaiMemoryConfig = { modeloSize: "27B", quantizacion: "Q2_0", gpuLayers: 99, contextSize: 262144 };
    const config27bQ1: BonsaiMemoryConfig = { modeloSize: "27B", quantizacion: "Q1_0", gpuLayers: 99, contextSize: 262144 };

    expect(calcularMemoriaBaseline(config27bQ1)).toBeLessThan(calcularMemoriaBaseline(config27bQ2));
  });

  it("ONNX usa más memoria que Q2_0", () => {
    const config27bQ2: BonsaiMemoryConfig = { modeloSize: "27B", quantizacion: "Q2_0", gpuLayers: 99, contextSize: 262144 };
    const config27bONNX: BonsaiMemoryConfig = { modeloSize: "27B", quantizacion: "ONNX", gpuLayers: 99, contextSize: 262144 };

    expect(calcularMemoriaBaseline(config27bONNX)).toBeGreaterThan(calcularMemoriaBaseline(config27bQ2));
  });

  it("gpuLayers incrementa memoria", () => {
    const configSinGpu: BonsaiMemoryConfig = { modeloSize: "27B", quantizacion: "Q2_0", gpuLayers: 0, contextSize: 262144 };
    const configConGpu: BonsaiMemoryConfig = { modeloSize: "27B", quantizacion: "Q2_0", gpuLayers: 50, contextSize: 262144 };

    expect(calcularMemoriaBaseline(configConGpu)).toBeGreaterThan(calcularMemoriaBaseline(configSinGpu));
  });
});

describe("simularSnapshotsMemoria", () => {
  it("genera snapshots con estructura correcta", () => {
    const config: BonsaiMemoryConfig = { modeloSize: "27B", quantizacion: "Q2_0", gpuLayers: 99, contextSize: 262144 };
    const snapshots = simularSnapshotsMemoria(config, 5);

    expect(snapshots).toHaveLength(5);
    expect(snapshots[0]).toEqual(expect.objectContaining({
      rssMb: expect.any(Number),
      vramMb: expect.any(Number),
      timestamp: expect.any(Number),
    }));
  });

  it("vram es ~85% de rss", () => {
    const config: BonsaiMemoryConfig = { modeloSize: "27B", quantizacion: "Q2_0", gpuLayers: 99, contextSize: 262144 };
    const snapshots = simularSnapshotsMemoria(config, 10);

    for (const s of snapshots) {
      expect(s.vramMb).toBeCloseTo(s.rssMb * 0.85, -2); // tolerancia ±100MB
    }
  });

  it("timestamp aumenta entre snapshots", () => {
    const config: BonsaiMemoryConfig = { modeloSize: "27B", quantizacion: "Q2_0", gpuLayers: 99, contextSize: 262144 };
    const snapshots = simularSnapshotsMemoria(config, 5);

    for (let i = 1; i < snapshots.length; i++) {
      expect(snapshots[i].timestamp).toBeGreaterThan(snapshots[i - 1].timestamp);
    }
  });
});

describe("evaluarSostenibilidadMemoria", () => {
  it("sin snapshots devuelve por defecto", () => {
    const resultado = evaluarSostenibilidadMemoria([]);
    expect(resultado.baselineMb).toBe(0);
    expect(resultado.peakMb).toBe(0);
    expect(resultado.leakDetected).toBe(false);
    expect(resultado.sustained).toBe(false);
  });

  it("detecta fuga con 3 crecimientos consecutivos", () => {
    const snapshots: MemorySnapshot[] = [
      { rssMb: 14500, vramMb: 12325, timestamp: 1000 },
      { rssMb: 14800, vramMb: 12580, timestamp: 2000 },
      { rssMb: 15100, vramMb: 12835, timestamp: 3000 },
      { rssMb: 15500, vramMb: 13175, timestamp: 4000 }, // creció >2% 4 veces
    ];

    const resultado = evaluarSostenibilidadMemoria(snapshots);
    expect(resultado.leakDetected).toBe(true);
    expect(resultado.sustained).toBe(false);
  });

  it("no detecta fuga con variación normal", () => {
    const snapshots: MemorySnapshot[] = [
      { rssMb: 14500, vramMb: 12325, timestamp: 1000 },
      { rssMb: 14550, vramMb: 12367, timestamp: 2000 },
      { rssMb: 14480, vramMb: 12308, timestamp: 3000 },
      { rssMb: 14520, vramMb: 12342, timestamp: 4000 },
      { rssMb: 14580, vramMb: 12393, timestamp: 5000 },
    ];

    const resultado = evaluarSostenibilidadMemoria(snapshots);
    expect(resultado.leakDetected).toBe(false);
    expect(resultado.sustained).toBe(true);
  });

  it("no sostenible si peak supera baseline en 20%", () => {
    const snapshots: MemorySnapshot[] = [
      { rssMb: 14500, vramMb: 12325, timestamp: 1000 },
      { rssMb: 14550, vramMb: 12367, timestamp: 2000 },
      { rssMb: 18000, vramMb: 15300, timestamp: 3000 }, // peak > baseline * 1.2
    ];

    const resultado = evaluarSostenibilidadMemoria(snapshots);
    expect(resultado.leakDetected).toBe(false);
    expect(resultado.sustained).toBe(false);
  });

  it("calcula métricas correctas", () => {
    const snapshots: MemorySnapshot[] = [
      { rssMb: 14500, vramMb: 12325, timestamp: 1000 },
      { rssMb: 14600, vramMb: 12410, timestamp: 2000 },
      { rssMb: 14400, vramMb: 12240, timestamp: 3000 },
      { rssMb: 14550, vramMb: 12367, timestamp: 4000 },
    ];

    const resultado = evaluarSostenibilidadMemoria(snapshots);
    expect(resultado.baselineMb).toBe(14500);
    expect(resultado.peakMb).toBe(14600);
    expect(resultado.averageMb).toBe(14512); // (14500+14600+14400+14550)/4 = 14512.5
    expect(resultado.leakDetected).toBe(false);
    expect(resultado.sustained).toBe(true);
  });
});

describe("validarMemoriaDisponible", () => {
  it("27B Q2_0 cabe en 32 GB RAM", () => {
    const config: BonsaiMemoryConfig = { modeloSize: "27B", quantizacion: "Q2_0", gpuLayers: 99, contextSize: 262144 };
    const resultado = validarMemoriaDisponible(config, 32);
    expect(resultado.cabe).toBe(true);
    expect(resultado.sobranteMb).toBeGreaterThan(8000);
  });

  it("27B Q2_0 NO cabe en 16 GB RAM", () => {
    const config: BonsaiMemoryConfig = { modeloSize: "27B", quantizacion: "Q2_0", gpuLayers: 99, contextSize: 262144 };
    const resultado = validarMemoriaDisponible(config, 16);
    expect(resultado.cabe).toBe(false);
  });

  it("8B Q2_0 cabe en 16 GB RAM", () => {
    const config: BonsaiMemoryConfig = { modeloSize: "8B", quantizacion: "Q2_0", gpuLayers: 99, contextSize: 65536 };
    const resultado = validarMemoriaDisponible(config, 16);
    expect(resultado.cabe).toBe(true);
  });

  it("1.7B ONNX cabe en 8 GB RAM", () => {
    const config: BonsaiMemoryConfig = { modeloSize: "1.7B", quantizacion: "ONNX", gpuLayers: 99, contextSize: 32768 };
    const resultado = validarMemoriaDisponible(config, 8);
    expect(resultado.cabe).toBe(true);
  });
});
