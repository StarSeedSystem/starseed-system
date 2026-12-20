import { describe, it, expect } from 'vitest';
import { aplicarEvento, Prueba, filtrar, ordenar, aCsv, resumen, Nota, Aprobacion } from '../tabla-pruebas';

describe('tabla-pruebas', () => {
  it('debe registrar una nueva prueba', () => {
    const pruebas: Prueba[] = [];
    const prueba: Prueba = {
      id: '1',
      titulo: 'Test 1',
      tipo: 'unitaria',
      area: 'core',
      plataforma: 'web',
      version: '1.0.0',
      estado: 'pendiente',
      aprobacion: null,
      notas: [],
      registradaPor: 'alex',
      fecha: '2026-12-20',
    };
    const resultado = aplicarEvento(pruebas, { tipo: 'registrar', prueba });
    expect(resultado).toHaveLength(1);
    expect(resultado[0].titulo).toBe('Test 1');
  });

  it('debe cambiar el estado de una prueba', () => {
    const prueba: Prueba = {
      id: '1',
      titulo: 'Test 1',
      tipo: 'unitaria',
      area: 'core',
      plataforma: 'web',
      version: '1.0.0',
      estado: 'pendiente',
      aprobacion: null,
      notas: [],
      registradaPor: 'alex',
      fecha: '2026-12-20',
    };
    const pruebas: Prueba[] = [prueba];
    const resultado = aplicarEvento(pruebas, { tipo: 'cambiar-estado', id: '1', estado: 'superada' });
    expect(resultado[0].estado).toBe('superada');
  });

  it('debe filtrar pruebas por estado', () => {
    const p1: Prueba = { id: '1', titulo: 'T1', tipo: 'unitaria', area: 'c', plataforma: 'w', version: '1', estado: 'superada', aprobacion: null, notas: [], registradaPor: 'a', fecha: '2026-12-20' };
    const p2: Prueba = { id: '2', titulo: 'T2', tipo: 'unitaria', area: 'c', plataforma: 'w', version: '1', estado: 'pendiente', aprobacion: null, notas: [], registradaPor: 'a', fecha: '2026-12-20' };
    const resultado = filtrar([p1, p2], { estado: 'superada' });
    expect(resultado).toHaveLength(1);
    expect(resultado[0].id).toBe('1');
  });

  it('debe filtrar pruebas por completadas', () => {
    const p1: Prueba = { id: '1', titulo: 'T1', tipo: 'unitaria', area: 'c', plataforma: 'w', version: '1', estado: 'superada', aprobacion: null, notas: [], registradaPor: 'a', fecha: '2026-12-20' };
    const p2: Prueba = { id: '2', titulo: 'T2', tipo: 'unitaria', area: 'c', plataforma: 'w', version: '1', estado: 'pendiente', aprobacion: null, notas: [], registradaPor: 'a', fecha: '2026-12-20' };
    const p3: Prueba = { id: '3', titulo: 'T3', tipo: 'unitaria', area: 'c', plataforma: 'w', version: '1', estado: 'fallida', aprobacion: null, notas: [], registradaPor: 'a', fecha: '2026-12-20' };
    const resultado = filtrar([p1, p2, p3], { completadas: true });
    expect(resultado).toHaveLength(2);
    expect(resultado.map(p => p.id)).toContain('1');
    expect(resultado.map(p => p.id)).toContain('3');
  });

  it('debe ordenar pruebas por fecha', () => {
    const p1: Prueba = { id: '1', titulo: 'T1', tipo: 'unitaria', area: 'c', plataforma: 'w', version: '1', estado: 'superada', aprobacion: null, notas: [], registradaPor: 'a', fecha: '2026-01-01' };
    const p2: Prueba = { id: '2', titulo: 'T2', tipo: 'unitaria', area: 'c', plataforma: 'w', version: '1', estado: 'pendiente', aprobacion: null, notas: [], registradaPor: 'a', fecha: '2026-02-01' };
    const resultado = ordenar([p1, p2], 'fecha');
    expect(resultado[0].id).toBe('2');
    expect(resultado[1].id).toBe('1');
  });

  it('debe anotar una prueba', () => {
    const prueba: Prueba = {
      id: '1',
      titulo: 'Test 1',
      tipo: 'unitaria',
      area: 'core',
      plataforma: 'web',
      version: '1.0.0',
      estado: 'pendiente',
      aprobacion: null,
      notas: [],
      registradaPor: 'alex',
      fecha: '2026-12-20',
    };
    const pruebas: Prueba[] = [prueba];
    const nota: Nota = { autor: 'alex', fecha: '2026-12-20', texto: 'Nota', paraFuturas: false };
    const resultado = aplicarEvento(pruebas, { tipo: 'anotar', id: '1', nota });
    expect(resultado[0].notas).toHaveLength(1);
    expect(resultado[0].notas[0].texto).toBe('Nota');
  });

  it('debe aprobar una prueba', () => {
    const prueba: Prueba = {
      id: '1',
      titulo: 'Test 1',
      tipo: 'unitaria',
      area: 'core',
      plataforma: 'web',
      version: '1.0.0',
      estado: 'pendiente',
      aprobacion: null,
      notas: [],
      registradaPor: 'alex',
      fecha: '2026-12-20',
    };
    const pruebas: Prueba[] = [prueba];
    const aprobacion: Aprobacion = { por: 'alex', fecha: '2026-12-20' };
    const resultado = aplicarEvento(pruebas, { tipo: 'aprobar', id: '1', aprobacion });
    expect(resultado[0].aprobacion).not.toBeNull();
    expect(resultado[0].aprobacion?.por).toBe('alex');
  });

  it('debe filtrar pruebas por aprobadas', () => {
    const p1: Prueba = { id: '1', titulo: 'T1', tipo: 'unitaria', area: 'c', plataforma: 'w', version: '1', estado: 'superada', aprobacion: { por: 'a', fecha: '2026-12-20' }, notas: [], registradaPor: 'a', fecha: '2026-12-20' };
    const p2: Prueba = { id: '2', titulo: 'T2', tipo: 'unitaria', area: 'c', plataforma: 'w', version: '1', estado: 'pendiente', aprobacion: null, notas: [], registradaPor: 'a', fecha: '2026-12-20' };
    const resultado = filtrar([p1, p2], { aprobadas: true });
    expect(resultado).toHaveLength(1);
    expect(resultado[0].id).toBe('1');
  });

  it('debe filtrar pruebas por con notas', () => {
    const p1: Prueba = { id: '1', titulo: 'T1', tipo: 'unitaria', area: 'c', plataforma: 'w', version: '1', estado: 'superada', aprobacion: null, notas: [{ autor: 'a', fecha: '2026-12-20', texto: 'N', paraFuturas: false }], registradaPor: 'a', fecha: '2026-12-20' };
    const p2: Prueba = { id: '2', titulo: 'T2', tipo: 'unitaria', area: 'c', plataforma: 'w', version: '1', estado: 'pendiente', aprobacion: null, notas: [], registradaPor: 'a', fecha: '2026-12-20' };
    const resultado = filtrar([p1, p2], { conNotas: true });
    expect(resultado).toHaveLength(1);
    expect(resultado[0].id).toBe('1');
  });

  it('debe ordenar pruebas por titulo', () => {
    const p1: Prueba = { id: '1', titulo: 'T1', tipo: 'unitaria', area: 'c', plataforma: 'w', version: '1', estado: 'superada', aprobacion: null, notas: [], registradaPor: 'a', fecha: '2026-01-01' };
    const p2: Prueba = { id: '2', titulo: 'T2', tipo: 'unitaria', area: 'c', plataforma: 'w', version: '1', estado: 'pendiente', aprobacion: null, notas: [], registradaPor: 'a', fecha: '2026-02-01' };
    const resultado = ordenar([p1, p2], 'titulo');
    expect(resultado[0].id).toBe('1');
    expect(resultado[1].id).toBe('2');
  });

  it('debe convertir pruebas a CSV', () => {
    const p1: Prueba = { id: '1', titulo: 'T1', tipo: 'unitaria', area: 'c', plataforma: 'w', version: '1', estado: 'superada', aprobacion: null, notas: [], registradaPor: 'a', fecha: '2026-12-20' };
    const csv = aCsv([p1]);
    expect(csv).toContain('1,T1,unitaria,superada,1,a,2026-12-20');
  });

  it('debe generar resumen de pruebas', () => {
    const p1: Prueba = { id: '1', titulo: 'T1', tipo: 'unitaria', area: 'c', plataforma: 'w', version: '1', estado: 'superada', aprobacion: null, notas: [], registradaPor: 'a', fecha: '2026-12-20' };
    const p2: Prueba = { id: '2', titulo: 'T2', tipo: 'unitaria', area: 'c', plataforma: 'w', version: '1', estado: 'pendiente', aprobacion: null, notas: [], registradaPor: 'a', fecha: '2026-12-20' };
    const res = resumen([p1, p2]);
    expect(res.total).toBe(2);
    expect(res.porcentajeSuperadas).toBe(50);
  });
});
