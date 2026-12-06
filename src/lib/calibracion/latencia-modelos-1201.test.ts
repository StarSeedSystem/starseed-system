import { describe, it, expect } from 'vitest';
import {
  calibrarLatencia,
  compararModelos,
  ResultadoLatencia,
} from './latencia-modelos-1201';

describe('calibracion-latencia-modelos', () => {
  describe('calibrarLatencia', () => {
    it('mide modelo pequeño Q2_0 de 2B', () => {
      const resultado = calibrarLatencia({
        tamanioParametros: 2,
        tipoQuantizacion: 'q2_0',
        tokens: 50,
      });

      expect(resultado).toBeDefined();
      expect(resultado.modelo).toContain('2B');
      expect(resultado.tamanioGB).toBeGreaterThan(0);
      expect(resultado.tiempoPrimeraToken_ms).toBeGreaterThan(0);
      expect(resultado.tiempoTotal_ms).toBeGreaterThan(0);
      expect(resultado.tokensPorSeg).toBeGreaterThan(0);
      expect(resultado.memoriaUtilizadaMB).toBeGreaterThan(0);
      expect(resultado.exitosa).toBe(true);
      expect(resultado.error).toBeUndefined();
    });

    it('mide modelo medio Q2_0 de 9B', () => {
      const resultado = calibrarLatencia({
        tamanioParametros: 9,
        tipoQuantizacion: 'q2_0',
        tokens: 50,
      });

      expect(resultado).toBeDefined();
      expect(resultado.tamanioGB).toBeGreaterThan(0);
      expect(resultado.tiempoPrimeraToken_ms).toBeGreaterThan(0);
      expect(resultado.tiempoTotal_ms).toBeGreaterThan(0);
      expect(resultado.tokensPorSeg).toBeGreaterThan(0);
      expect(resultado.memoriaUtilizadaMB).toBeGreaterThan(0);
      expect(resultado.exitosa).toBe(true);
    });

    it('mide modelo grande Q2_0 de 27B', () => {
      const resultado = calibrarLatencia({
        tamanioParametros: 27,
        tipoQuantizacion: 'q2_0',
        tokens: 50,
      });

      expect(resultado).toBeDefined();
      expect(resultado.tamanioGB).toBeGreaterThan(0);
      expect(resultado.tiempoTotal_ms).toBeGreaterThan(0);
      expect(resultado.tokensPorSeg).toBeGreaterThan(0);
      expect(resultado.exitosa).toBe(true);
    });

    it('mide modelo BitNet pequeño de 2B', () => {
      const resultado = calibrarLatencia({
        tamanioParametros: 2,
        tipoQuantizacion: 'bitnet',
        tokens: 50,
      });

      expect(resultado).toBeDefined();
      expect(resultado.modelo).toContain('BitNet');
      expect(resultado.exitosa).toBe(true);
    });

    it('mide modelo FP16 pequeño de 2B', () => {
      const resultado = calibrarLatencia({
        tamanioParametros: 2,
        tipoQuantizacion: 'fp16',
        tokens: 50,
      });

      expect(resultado).toBeDefined();
      expect(resultado.exitosa).toBe(true);
      expect(resultado.tokensPorSeg).toBeGreaterThan(0);
    });

    it('devuelve exitosa=false en parámetros inválidos', () => {
      const resultado = calibrarLatencia({
        tamanioParametros: 0,
        tipoQuantizacion: 'q2_0' as any,
        tokens: 50,
      });

      expect(resultado.exitosa).toBe(false);
      expect(typeof resultado.error).toBe('string');
    });

    it('valora que tiempoTotal >= tiempoPrimeraToken', () => {
      const resultado = calibrarLatencia({
        tamanioParametros: 27,
        tipoQuantizacion: 'q2_0',
        tokens: 50,
      });

      expect(resultado.tiempoTotal_ms).toBeGreaterThanOrEqual(
        resultado.tiempoPrimeraToken_ms,
      );
    });

    it('genera nombre de modelo coherente', () => {
      const resultado = calibrarLatencia({
        tamanioParametros: 9,
        tipoQuantizacion: 'bitnet',
        tokens: 50,
      });

      expect(resultado.modelo).toMatch(/9B BitNet/);
    });
  });

  describe('compararModelos', () => {
    it('compara los 6 combos tamaño×tipo (2B,9B,27B × Q2_0,BitNet)', () => {
      const resultados = compararModelos();

      expect(resultados).toHaveLength(6);
    });

    it('cada resultado tiene el formato esperado', () => {
      const resultados = compararModelos();

      for (const r of resultados) {
        expect(r).toHaveProperty('modelo');
        expect(r).toHaveProperty('tamanioGB');
        expect(r).toHaveProperty('tokensPorSeg');
        expect(r).toHaveProperty('tiempoPrimeraToken_ms');
        expect(r).toHaveProperty('tiempoTotal_ms');
        expect(r).toHaveProperty('memoriaUtilizadaMB');
        expect(r).toHaveProperty('exitosa');
        expect(typeof r.exitosa).toBe('boolean');
        if (!r.exitosa) {
          expect(r).toHaveProperty('error');
        }
      }
    });

    it('modelos más grandes tienen menor throughput', () => {
      const resultados = compararModelos();

      const q2_0_pequeño = resultados.find(
        (r) => r.modelo?.includes('2B') && r.modelo?.includes('Q2_0'),
      );
      const q2_0_grande = resultados.find(
        (r) => r.modelo?.includes('27B') && r.modelo?.includes('Q2_0'),
      );

      expect(q2_0_pequeño).toBeDefined();
      expect(q2_0_grande).toBeDefined();
      expect(q2_0_pequeño?.tokensPorSeg).toBeGreaterThan(
        q2_0_grande?.tokensPorSeg,
      );
    });

    it('primera token más rápida en modelos pequeños', () => {
      const resultados = compararModelos();

      const primeros = resultados
        .filter((r) => r.modelo?.includes('2B'))
        .map((r) => r.tiempoPrimeraToken_ms);
      const ultimos = resultados
        .filter((r) => r.modelo?.includes('27B'))
        .map((r) => r.tiempoPrimeraToken_ms);

      expect(Math.min(...primeros)).toBeLessThan(Math.max(...ultimos));
    });
  });
});