import { describe, it, expect } from 'vitest';
import { elegirModelo } from './reglas-enrutamiento';

describe('elegirModelo', () => {
  describe('chat vivo', () => {
    it('asigna aurora-prime para chat con RAM suficiente', () => {
      const resultado = elegirModelo('chat', 8);
      expect(resultado.modelo).toBe('aurora-prime');
      expect(resultado.proveedor).toBe('astraura-158');
      expect(resultado.fallbackAplicado).toBe(false);
    });

    it('asigna aurora-prime con 4GB exactos', () => {
      const resultado = elegirModelo('chat', 4);
      expect(resultado.modelo).toBe('aurora-prime');
      expect(resultado.fallbackAplicado).toBe(false);
    });
  });

  describe('escritura', () => {
    it('asigna gemini-flash-lite con RAM suficiente', () => {
      const resultado = elegirModelo('escritura', 16);
      expect(resultado.modelo).toBe('gemini-flash-lite');
      expect(resultado.proveedor).toBe('gemini');
      expect(resultado.fallbackAplicado).toBe(false);
    });
  });

  describe('produccion', () => {
    it('asigna gemini-4-neo con RAM suficiente', () => {
      const resultado = elegirModelo('produccion', 8);
      expect(resultado.modelo).toBe('gemini-4-neo');
      expect(resultado.proveedor).toBe('gemini');
      expect(resultado.fallbackAplicado).toBe(false);
    });
  });

  describe('prueba', () => {
    it('asigna gemini-3.8-flash-bajo con RAM suficiente', () => {
      const resultado = elegirModelo('prueba', 8);
      expect(resultado.modelo).toBe('gemini-3.8-flash-bajo');
      expect(resultado.proveedor).toBe('gemini');
      expect(resultado.fallbackAplicado).toBe(false);
    });
  });

  describe('fallback por memoria baja', () => {
    it('fallback a flash-bajo para chat con RAM < 4GB', () => {
      const resultado = elegirModelo('chat', 2);
      expect(resultado.modelo).toBe('gemini-3.8-flash-bajo');
      expect(resultado.fallbackAplicado).toBe(true);
    });

    it('fallback a flash-lite para escritura con RAM < 4GB', () => {
      const resultado = elegirModelo('escritura', 3);
      expect(resultado.modelo).toBe('gemini-flash-lite');
      expect(resultado.fallbackAplicado).toBe(true);
    });

    it('fallback a flash-lite para produccion con RAM < 4GB', () => {
      const resultado = elegirModelo('produccion', 1);
      expect(resultado.modelo).toBe('gemini-flash-lite');
      expect(resultado.fallbackAplicado).toBe(true);
    });

    it('fallback a flash-bajo para prueba con RAM < 4GB', () => {
      const resultado = elegirModelo('prueba', 0);
      expect(resultado.modelo).toBe('gemini-3.8-flash-bajo');
      expect(resultado.fallbackAplicado).toBe(true);
    });
  });

  describe('border cases', () => {
    it('usa flash-bajo para chat con exactamente 3.9GB aproximado', () => {
      const resultado = elegirModelo('chat', 3);
      expect(resultado.fallbackAplicado).toBe(true);
    });
  });
});