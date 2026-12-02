import { describe, it, expect } from 'vitest';
import { monitoreaSaludEnjambre, type EstadoSaludEnjambre } from '../salud-enjambre';

describe('Monitoreo salud enjambre', () => {
  it('debe devolver objeto con campos esperados', () => {
    const neuronas = [
      { id: '1', activa: true, ultima_comunicacion: Date.now(), latencia: 50 },
      { id: '2', activa: false, ultima_comunicacion: 0, latencia: 0 },
      { id: '3', activa: true, ultima_comunicacion: Date.now() - 1000, latency: 100 },
    ];

    const resultado = monitoreaSaludEnjambre(neuronas);

    expect(resultado).toHaveProperty('neuronas_activas');
    expect(resultado).toHaveProperty('neuronas_inactivas');
    expect(resultado).toHaveProperty('latencia_promedio_ms');
    expect(resultado).toHaveProperty('mensajes_segundos');
    expect(resultado).toHaveProperty('salud_general');
  });

  it('debe contar neuronas activas e inactivas correctamente', () => {
    const neuronas = [
      { id: '1', activa: true, ultima_comunicacion: Date.now(), latencia: 50 },
      { id: '2', activa: false, ultima_comunicacion: 0, latencia: 0 },
      { id: '3', activa: true, ultima_comunicacion: Date.now() - 1000, latencia: 100 },
    ];

    const resultado = monitoreaSaludEnjambre(neuronas);

    expect(resultado.neuronas_activas).toBe(2);
    expect(resultado.neuronas_inactivas).toBe(1);
  });

  it('debe calcular salud_general entre 0 y 100', () => {
    const neuronas = [
      { id: '1', activa: true, ultima_comunicacion: Date.now(), latencia: 50 },
      { id: '2', activa: true, ultima_comunicacion: Date.now(), latencia: 30 },
      { id: '3', activa: true, ultima_comunicacion: Date.now(), latencia: 40 },
    ];

    const resultado = monitoreaSaludEnjambre(neuronas);

    expect(resultado.salud_general).toBeGreaterThanOrEqual(0);
    expect(resultado.salud_general).toBeLessThanOrEqual(100);
  });

  it('debe manejar array vacío', () => {
    const neuronas: Array<{ id: string; activa: boolean; ultima_comunicacion: number; latencia: number }> = [];

    const resultado = monitoreaSaludEnjambre(neuronas);

    expect(resultado.neuronas_activas).toBe(0);
    expect(resultado.neuronas_inactivas).toBe(0);
    expect(resultado.salud_general).toBe(0);
  });
});