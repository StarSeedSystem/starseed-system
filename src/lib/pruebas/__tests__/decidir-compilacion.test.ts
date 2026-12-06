import { describe, it, expect } from 'vitest';
import { decidirCompilacion, type CommitMain } from '../decidir-compilacion';

describe('decidirCompilacion', () => {
  it('lista vacía → no compilar', () => {
    const result = decidirCompilacion([], null);
    expect(result).toEqual({ compilar: false, sha: null, motivo: 'sin commits' });
  });

  it('sin cambios nativos → no compilar', () => {
    const commits: readonly CommitMain[] = [
      { sha: 'a1', fecha: '2024-01-01T00:00:00Z', tocaNativo: false, ci: 'verde' },
      { sha: 'a2', fecha: '2024-01-02T00:00:00Z', tocaNativo: false, ci: 'verde' },
    ];
    const result = decidirCompilacion(commits, null);
    expect(result).toEqual({ compilar: false, sha: null, motivo: 'sin arreglos nativos nuevos' });
  });

  it('nativo con último commit en rojo → no compilar', () => {
    const commits: readonly CommitMain[] = [
      { sha: 'a1', fecha: '2024-01-01T00:00:00Z', tocaNativo: true, ci: 'verde' },
      { sha: 'a2', fecha: '2024-01-02T00:00:00Z', tocaNativo: true, ci: 'rojo' },
    ];
    const result = decidirCompilacion(commits, null);
    expect(result).toEqual({ compilar: false, sha: null, motivo: 'la última versión no tiene CI verde' });
  });

  it('nativo con último commit en pendiente → no compilar', () => {
    const commits: readonly CommitMain[] = [
      { sha: 'a1', fecha: '2024-01-01T00:00:00Z', tocaNativo: true, ci: 'verde' },
      { sha: 'a2', fecha: '2024-01-02T00:00:00Z', tocaNativo: true, ci: 'pendiente' },
    ];
    const result = decidirCompilacion(commits, null);
    expect(result).toEqual({ compilar: false, sha: null, motivo: 'la última versión no tiene CI verde' });
  });

  it('nativo intermedio con último commit en verde → compila el ÚLTIMO', () => {
    const commits: readonly CommitMain[] = [
      { sha: 'a1', fecha: '2024-01-01T00:00:00Z', tocaNativo: true, ci: 'verde' },
      { sha: 'a2', fecha: '2024-01-02T00:00:00Z', tocaNativo: false, ci: 'verde' },
      { sha: 'a3', fecha: '2024-01-03T00:00:00Z', tocaNativo: true, ci: 'verde' },
    ];
    const result = decidirCompilacion(commits, null);
    expect(result.compilar).toBe(true);
    expect(result.sha).toBe('a3');
    expect(result.motivo).toBe('última versión con arreglos nativos y CI verde');
  });

  it('ultimoShaCompilado desconocido → trata como null', () => {
    const commits: readonly CommitMain[] = [
      { sha: 'a1', fecha: '2024-01-01T00:00:00Z', tocaNativo: true, ci: 'verde' },
    ];
    const result = decidirCompilacion(commits, 'sha-inexistente');
    expect(result.compilar).toBe(true);
    expect(result.sha).toBe('a1');
  });

  it('entrada desordenada → ordena por fecha', () => {
    const commits: readonly CommitMain[] = [
      { sha: 'a3', fecha: '2024-01-03T00:00:00Z', tocaNativo: true, ci: 'verde' },
      { sha: 'a1', fecha: '2024-01-01T00:00:00Z', tocaNativo: true, ci: 'verde' },
      { sha: 'a2', fecha: '2024-01-02T00:00:00Z', tocaNativo: false, ci: 'verde' },
    ];
    const result = decidirCompilacion(commits, null);
    expect(result.compilar).toBe(true);
    expect(result.sha).toBe('a3');
  });

  it('no muta la entrada', () => {
    const commits: CommitMain[] = [
      { sha: 'a3', fecha: '2024-01-03T00:00:00Z', tocaNativo: true, ci: 'verde' },
      { sha: 'a1', fecha: '2024-01-01T00:00:00Z', tocaNativo: true, ci: 'verde' },
    ];
    const original = [...commits];
    decidirCompilacion(commits, null);
    expect(commits).toEqual(original);
  });

  it('ultimoShaCompilado filtra commits previos', () => {
    const commits: readonly CommitMain[] = [
      { sha: 'a1', fecha: '2024-01-01T00:00:00Z', tocaNativo: true, ci: 'verde' },
      { sha: 'a2', fecha: '2024-01-02T00:00:00Z', tocaNativo: true, ci: 'verde' },
      { sha: 'a3', fecha: '2024-01-03T00:00:00Z', tocaNativo: false, ci: 'verde' },
    ];
    const result = decidirCompilacion(commits, 'a1');
    expect(result.compilar).toBe(false);
    expect(result.motivo).toBe('sin arreglos nativos nuevos');
  });

  it('compila cuando hay nativo nuevo y último en verde', () => {
    const commits: readonly CommitMain[] = [
      { sha: 'a1', fecha: '2024-01-01T00:00:00Z', tocaNativo: false, ci: 'verde' },
      { sha: 'a2', fecha: '2024-01-02T00:00:00Z', tocaNativo: true, ci: 'verde' },
    ];
    const result = decidirCompilacion(commits, null);
    expect(result.compilar).toBe(true);
    expect(result.sha).toBe('a2');
    expect(result.motivo).toBe('última versión con arreglos nativos y CI verde');
  });
});