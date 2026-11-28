import { describe, it, expect } from 'vitest';
import {
  type SpbitnetBenchmarkConfig,
  type SpbitnetBenchmarkResult,
  type GpuSpecs,
  estimarRendimientoSpbitnet,
  validarConfigBenchmark,
} from '../spbitnet-benchmark';

describe('spbitnet-benchmark', () => {
  const gpuBase: GpuSpecs = { nombre: 'A100', memoriaGB: 40, tensorCores: true, arquitectura: 'Ampere' };
  const configBase: SpbitnetBenchmarkConfig = {
    modeloParametros: 2_000_000_000,
    dispersionObjetivo: 0.5,
    gpu: gpuBase,
    batchSize: 1,
    seqLength: 2048,
  };

  it('valida configuración correcta', () => {
    const r = validarConfigBenchmark(configBase);
    expect(r.valida).toBe(true);
    expect(r.errores).toHaveLength(0);
  });

  it('rechaza GPU sin tensor cores', () => {
    const config: SpbitnetBenchmarkConfig = { ...configBase, gpu: { ...gpuBase, tensorCores: false, arquitectura: 'Turing' } };
    const r = validarConfigBenchmark(config);
    expect(r.valida).toBe(false);
    expect(r.errores.some(e => e.includes('tensor cores'))).toBe(true);
  });

  it('rechaza dispersión fuera de rango', () => {
    const config = { ...configBase, dispersionObjetivo: 0.8 };
    const r = validarConfigBenchmark(config);
    expect(r.valida).toBe(false);
    expect(r.errores.some(e => e.toLowerCase().includes('dispersión'))).toBe(true);
  });

  it('estima rendimiento con ganancia esperada > 1x', () => {
    const r = estimarRendimientoSpbitnet(configBase);
    expect(r.tokensPorSegundo).toBeGreaterThan(0);
    expect(r.gananciaVsDenso).toBeGreaterThan(1.0);
    expect(r.latenciaMs).toBeGreaterThan(0);
    expect(r.motivos.length).toBeGreaterThan(0);
  });

  it('escala con batch size', () => {
    const r1 = estimarRendimientoSpbitnet({ ...configBase, batchSize: 1 });
    const r4 = estimarRendimientoSpbitnet({ ...configBase, batchSize: 4 });
    expect(r4.tokensPorSegundo).toBeGreaterThan(r1.tokensPorSegundo);
  });

  it('A100 supera a T4 en throughput', () => {
    const rA100 = estimarRendimientoSpbitnet({ ...configBase, gpu: { nombre: 'A100', memoriaGB: 40, tensorCores: true, arquitectura: 'Ampere' } });
    const rT4 = estimarRendimientoSpbitnet({ ...configBase, gpu: { nombre: 'T4', memoriaGB: 16, tensorCores: true, arquitectura: 'Turing' } });
    expect(rA100.tokensPorSegundo).toBeGreaterThan(rT4.tokensPorSegundo);
  });
});