// Pruebas puras para Ternary Bonsai 2.5 27B manejo de memoria
// Sin red, sin credenciales, sin git - usando vitest globals: false

import { describe, it, expect } from "vitest";

export interface MemorySnapshot {
  rssMb: number;
  vramMb: number;
  timestamp: number;
}

export interface BonsaiMemoryConfig {
  modeloSize: "27B" | "8B" | "4B" | "1.7B";
  quantizacion: "Q2_0" | "Q1_0" | "ONNX";
  gpuLayers: number;
  contextSize: number;
}

export interface BonsaiMemoryResult {
  baselineMb: number;
  peakMb: number;
  averageMb: number;
  leakDetected: boolean;
  sustained: boolean;
}

/**
 * Calcula la línea base de memoria para un modelo Bonsai según su tamaño y cuantización.
 * Función pura sin dependencias de sistema.
 */
export function calcularMemoriaBaseline(config: BonsaiMemoryConfig): number {
  const basePorTamanio: Record<BonsaiMemoryConfig["modeloSize"], number> = {
    "27B": 14500,
    "8B": 5200,
    "4B": 2800,
    "1.7B": 1200,
  };

  const factorQuantizacion: Record<BonsaiMemoryConfig["quantizacion"], number> = {
    "Q2_0": 1.0,
    "Q1_0": 0.85,
    "ONNX": 1.2,
  };

  let base = basePorTamanio[config.modeloSize] * factorQuantizacion[config.quantizacion];

  if (config.gpuLayers > 0 && config.gpuLayers <= 99) {
    base += Math.round(config.gpuLayers * 12);
  }

  return Math.round(base);
}

/**
 * Simula snapshots de memoria a lo largo de ciclos de inferencia.
 */
export function simularSnapshotsMemoria(config: BonsaiMemoryConfig, ciclos: number): MemorySnapshot[] {
  const baseline = calcularMemoriaBaseline(config);
  const snapshots: MemorySnapshot[] = [];

  for (let i = 0; i < ciclos; i++) {
    const variacion = (Math.random() - 0.5) * 100; // ±50 MB variación natural
    const rssMb = Math.max(0, Math.round(baseline + variacion));
    const vramMb = Math.round(rssMb * 0.85);

    snapshots.push({
      rssMb,
      vramMb,
      timestamp: Date.now() + i * 1000,
    });
  }

  return snapshots;
}

/**
 * Valida sostenibilidad de memoria detectando fugas y evaluando estabilidad.
 */
export function evaluarSostenibilidadMemoria(snapshots: MemorySnapshot[]): BonsaiMemoryResult {
  if (snapshots.length === 0) {
    return { baselineMb: 0, peakMb: 0, averageMb: 0, leakDetected: false, sustained: false };
  }

  const rssValues = snapshots.map((s) => s.rssMb);
  const baselineMb = rssValues[0];
  const peakMb = Math.max(...rssValues);
  const averageMb = Math.round(rssValues.reduce((a, b) => a + b, 0) / rssValues.length);

  // Detectar fuga: crecimiento sostenido > 5% respecto a baseline
  let fuga = false;
  let crecimientosConsecutivos = 0;
  for (let i = 1; i < rssValues.length; i++) {
    if (rssValues[i] > rssValues[i - 1] * 1.02) {
      crecimientosConsecutivos++;
      if (crecimientosConsecutivos >= 3) {
        fuga = true;
        break;
      }
    } else {
      crecimientosConsecutivos = 0;
    }
  }

  // Sostenible: no hay fuga Y peak no supera baseline en > 20%
  const sostenible = !fuga && peakMb <= baselineMb * 1.2;

  return {
    baselineMb,
    peakMb,
    averageMb,
    leakDetected: fuga,
    sustained: sostenible,
  };
}

/**
 * Valida que el modelo 27B Q2_0 cabe en la memoria disponible del sistema.
 */
export function validarMemoriaDisponible(config: BonsaiMemoryConfig, ramTotalGb: number): { cabe: boolean; sobranteMb: number } {
  const requeridaMb = calcularMemoriaBaseline(config);
  const disponibleMb = Math.floor(ramTotalGb * 1024 * 0.75); // 75% de RAM para el modelo
  return {
    cabe: requeridaMb <= disponibleMb,
    sobranteMb: disponibleMb - requeridaMb,
  };
}
