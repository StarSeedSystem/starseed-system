import { describe, it, expect } from 'vitest';
import { veredictoPruebaFin, type LineaRegistro } from './veredicto-prueba-fin';

describe('veredictoPruebaFin', () => {
  const lineas: LineaRegistro[] = [
    { aparato: 'CONDUCTOR', texto: 'prueba-fin prueba-001 ok Configuración correcta' },
    { aparato: 'CONDUCTOR', texto: 'prueba-fin prueba-002 fallo timeout' },
    { aparato: 'OTRO', texto: 'prueba-fin prueba-003 ok' },
    { aparato: 'CONDUCTOR', texto: 'otra cosa cualquier cosa' },
    { aparato: 'CONDUCTOR', texto: 'prueba-fin mal formado' },
    { aparato: 'CONDUCTOR', texto: 'prueba-fin prueba-001 ok' },
  ];

  it('devuelve sin-veredicto para lista vacía', () => {
    const resultado = veredictoPruebaFin([], 'CONDUCTOR', 'prueba-001');
    expect(resultado.estado).toBe('sin-veredicto');
    expect(resultado.motivo).toContain('No hay líneas');
  });

  it('busca la última línea del aparato controlado y la ignora la del conductor', () => {
    // La última línea CONDUCTOR es "prueba-fin prueba-001 ok" -> bien
    const resultado = veredictoPruebaFin(lineas, 'CONDUCTOR', 'prueba-001');
    expect(resultado.estado).toBe('bien');
    expect(resultado.motivo).toContain('ok');
  });

  it('ignora las líneas prueba-fin de otros aparatos', () => {
    // aparatoControlado=CONDUCTOR, no hay líneas CONDUCTOR con id prueba-003
    // La última línea CONDUCTOR es "prueba-fin prueba-001 ok" (id=prueba-001)
    // Como idPrueba es "prueba-003" y la última línea CONDUCTOR tiene id "prueba-001", da sin-veredicto
    const resultado = veredictoPruebaFin(lineas, 'CONDUCTOR', 'prueba-003');
    expect(resultado.estado).toBe('sin-veredicto');
    expect(resultado.motivo).toContain('ID de prueba diferente');
  });

  it('devuelve sin-veredicto para línea mal formada', () => {
    // Test con líneas que terminan en "prueba-fin mal formado"
    const lineasMalFormada: LineaRegistro[] = [
      { aparato: 'CONDUCTOR', texto: 'prueba-fin mal formado' },
    ];
    const resultado = veredictoPruebaFin(lineasMalFormada, 'CONDUCTOR', 'prueba-001');
    expect(resultado.estado).toBe('sin-veredicto');
    expect(resultado.motivo).toContain('mal formada');
  });

  it('el id de otra prueba no cuenta', () => {
    // La última línea CONDUCTOR es "prueba-fin prueba-001 ok", pero se busca id prueba-002
    const resultado = veredictoPruebaFin(lineas, 'CONDUCTOR', 'prueba-002');
    expect(resultado.estado).toBe('sin-veredicto');
    expect(resultado.motivo).toContain('ID de prueba diferente');
  });

  it('devuelve mal para resultado fallo', () => {
    // Necesitamos que la última línea CONDUCTOR con id prueba-002 sea fallo
    const lineasFallo: LineaRegistro[] = [
      { aparato: 'CONDUCTOR', texto: 'prueba-fin prueba-002 fallo timeout' },
    ];
    const resultado = veredictoPruebaFin(lineasFallo, 'CONDUCTOR', 'prueba-002');
    expect(resultado.estado).toBe('mal');
    expect(resultado.motivo).toContain('fallo');
  });

  it('incluye el detalle en el motivo cuando está presente', () => {
    const lineasConDetalle: LineaRegistro[] = [
      { aparato: 'CONDUCTOR', texto: 'prueba-fin prueba-001 fallo detalle extra' },
    ];
    const resultado = veredictoPruebaFin(lineasConDetalle, 'CONDUCTOR', 'prueba-001');
    expect(resultado.estado).toBe('mal');
    expect(resultado.motivo).toContain('detalle extra');
  });

  it('devuelve bien con ok y detalle', () => {
    const lineasOkDetalle: LineaRegistro[] = [
      { aparato: 'CONDUCTOR', texto: 'prueba-fin prueba-001 ok todo correcto' },
    ];
    const resultado = veredictoPruebaFin(lineasOkDetalle, 'CONDUCTOR', 'prueba-001');
    expect(resultado.estado).toBe('bien');
    expect(resultado.motivo).toContain('todo correcto');
  });
});