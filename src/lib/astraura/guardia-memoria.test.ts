import { describe, it, expect } from 'vitest';
import { decidirCarga } from '@/lib/astraura/guardia-memoria';

describe('decidirCarga', () => {
  const mac = {
    ramTotalGB: 8,
    ramLibreGB: 0.5,
    intercambioUsadoGB: 8,
    intercambioTotalGB: 8,
  };

  const a1 = {
    ramTotalGB: 12,
    ramLibreGB: 5.8,
    intercambioUsadoGB: 0,
    intercambioTotalGB: 1,
  };

  const a1_con_margen_2 = {
    ...a1,
    ramLibreGB: 5.8,
  };

  it('Mac: intercambio lleno al 100% → rechazar', () => {
    const resultado = decidirCarga(mac, { modeloGB: 1 });
    expect(resultado.accion).toBe('rechazar');
    expect(resultado.motivo).toContain('intercambio');
    expect(resultado.sobranteGB).toBeLessThanOrEqual(0);
  });

  it('A1: 5.8 libres, modelo 2.56, margen por defecto 1 → cargar', () => {
    const resultado = decidirCarga(a1, { modeloGB: 2.56 });
    expect(resultado.accion).toBe('cargar');
    expect(resultado.motivo).toContain('cabe');
    expect(resultado.sobranteGB).toBeCloseTo(2.24, 2);
  });

  it('A1 con margen explícito 1 y modelo 2.56 → cargar', () => {
    const resultado = decidirCarga(a1_con_margen_2, { modeloGB: 2.56, margenGB: 1 });
    expect(resultado.accion).toBe('cargar');
    expect(resultado.sobranteGB).toBeCloseTo(2.24, 2);
  });

  it('Descargar-otro: al descargar modelo más grande cabría', () => {
    const resultado = decidirCarga(
      { ramTotalGB: 8, ramLibreGB: 2, intercambioUsadoGB: 0, intercambioTotalGB: 8 },
      { modeloGB: 3 },
      [3]
    );
    expect(resultado.accion).toBe('descargar-otro');
    expect(resultado.motivo).toContain('descargar');
  });

  it('Márgen por defecto es 1 cuando no se especifica', () => {
    const resultado = decidirCarga(
      { ramTotalGB: 8, ramLibreGB: 3, intercambioUsadoGB: 0, intercambioTotalGB: 8 },
      { modeloGB: 1 }
    );
    expect(resultado.accion).toBe('cargar');
    expect(resultado.sobranteGB).toBeCloseTo(1, 2);
  });

  it('Entrada inválida negativa lanza Error en español', () => {
    expect(() =>
      decidirCarga(
        { ramTotalGB: -1, ramLibreGB: 5, intercambioUsadoGB: 0, intercambioTotalGB: 8 } as any,
        { modeloGB: 1 }
      )
    ).toThrow('no pueden ser negativos');

    expect(() =>
      decidirCarga(
        { ramTotalGB: 8, ramLibreGB: 5, intercambioUsadoGB: 0, intercambioTotalGB: -1 } as any,
        { modeloGB: 1 }
      )
    ).toThrow('no pueden ser negativos');

    expect(() =>
      decidirCarga(
        { ramTotalGB: 8, ramLibreGB: 5, intercambioUsadoGB: 0, intercambioTotalGB: 8 } as any,
        { modeloGB: -1 } as any
      )
    ).toThrow('no pueden ser negativos');
  });

  it('Entrada inválida NaN lanza Error en español', () => {
    expect(() =>
      decidirCarga(
        { ramTotalGB: NaN, ramLibreGB: 5, intercambioUsadoGB: 0, intercambioTotalGB: 8 } as any,
        { modeloGB: 1 }
      )
    ).toThrow('no pueden ser NaN o Infinity');
  });

  it('Caso donde no cabe y no hay modelos cargados → rechazar', () => {
    const resultado = decidirCarga(
      { ramTotalGB: 8, ramLibreGB: 1, intercambioUsadoGB: 0, intercambioTotalGB: 8 },
      { modeloGB: 3 }
    );
    expect(resultado.accion).toBe('rechazar');
    expect(resultado.motivo).toContain('no cabe');
  });
});