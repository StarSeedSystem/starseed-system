import { describe, it, expect } from 'vitest';
import { veredictoPruebaFin } from './veredicto-prueba-fin';

describe('veredictoPruebaFin', () => {
  it('devuelve sin-veredicto para lista vacía', () => {
    const resultado = veredictoPruebaFin([], 'A', 'P1');
    expect(resultado.estado).toBe('sin-veredicto');
  });

  it('devuelve sin-veredicto si no hay línea del aparato controlado', () => {
    const lineas = [{ aparato: 'B', texto: 'prueba-fin P1 ok' }];
    const resultado = veredictoPruebaFin(lineas, 'A', 'P1');
    expect(resultado.estado).toBe('sin-veredicto');
  });

  it('ignora líneas del conductor y toma la última del aparato controlado', () => {
    const lineas = [
      { aparato: 'A', texto: 'prueba-fin P1 ok' },
      { aparato: 'CONDUCTOR', texto: 'prueba-fin P1 fallo detalle' },
      { aparato: 'A', texto: 'prueba-fin P1 fallo error crítico' },
    ];
    const resultado = veredictoPruebaFin(lineas, 'A', 'P1');
    expect(resultado.estado).toBe('mal');
    expect(resultado.motivo).toBe('error crítico');
  });

  it('devuelve mal para fallo sin detalle', () => {
    const lineas = [{ aparato: 'A', texto: 'prueba-fin P1 fallo' }];
    const resultado = veredictoPruebaFin(lineas, 'A', 'P1');
    expect(resultado.estado).toBe('mal');
    expect(resultado.motivo).toBe('Fallo detectado');
  });

  it('ignora id de otra prueba', () => {
    const lineas = [{ aparato: 'A', texto: 'prueba-fin P2 ok' }];
    const resultado = veredictoPruebaFin(lineas, 'A', 'P1');
    expect(resultado.estado).toBe('sin-veredicto');
  });

  it('devuelve sin-veredicto para formato mal formado', () => {
    const lineas = [{ aparato: 'A', texto: 'prueba-fin P1' }];
    const resultado = veredictoPruebaFin(lineas, 'A', 'P1');
    expect(resultado.estado).toBe('sin-veredicto');
  });
});
