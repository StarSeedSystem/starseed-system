import { describe, it, expect, beforeEach } from 'vitest';
import { guardarNota, leerNota, type Nota, MAX_TEMAS } from '../notas-revision';

describe('notas-revision', () => {
  let almacen: Map<string, Nota>;

  beforeEach(() => {
    almacen = new Map();
  });

  it('guarda una nota nueva correctamente', () => {
    const res = guardarNota(almacen, { tema: 'test', texto: 'hola', revisionEsperada: 0 });
    expect(res.ok).toBe(true);
    const nota = leerNota(almacen, 'test');
    expect(nota).not.toBeNull();
    expect(nota?.texto).toBe('hola');
    expect(nota?.revision).toBe(1);
  });

  it('falla al guardar con revision incorrecta', () => {
    guardarNota(almacen, { tema: 'test', texto: 'v1', revisionEsperada: 0 });
    const res = guardarNota(almacen, { tema: 'test', texto: 'v2', revisionEsperada: 0 });
    expect(res.ok).toBe(false);
    expect(res.motivo).toBe('revision-vieja');
    expect(res.actual).toBe('v1');
    expect(res.revision).toBe(1);
  });

  it('respeta limites de bytes para perfil', () => {
    const textoGrande = 'a'.repeat(4097);
    const res = guardarNota(almacen, { tema: 'perfil', texto: textoGrande, revisionEsperada: 0 });
    expect(res.ok).toBe(false);
    expect(res.motivo).toBe('demasiado-grande');
  });

  it('respeta limites de bytes para otros temas', () => {
    const textoGrande = 'a'.repeat(8193);
    const res = guardarNota(almacen, { tema: 'otro', texto: textoGrande, revisionEsperada: 0 });
    expect(res.ok).toBe(false);
    expect(res.motivo).toBe('demasiado-grande');
  });

  it('limita el numero total de temas', () => {
    for (let i = 0; i < MAX_TEMAS; i++) {
      guardarNota(almacen, { tema: `tema${i}`, texto: 'data', revisionEsperada: 0 });
    }
    const res = guardarNota(almacen, { tema: 'tema_nuevo', texto: 'data', revisionEsperada: 0 });
    expect(res.ok).toBe(false);
    expect(res.motivo).toBe('limite-temas');
  });

  it('permite actualizar un tema existente dentro del limite', () => {
    guardarNota(almacen, { tema: 'tema1', texto: 'v1', revisionEsperada: 0 });
    const res = guardarNota(almacen, { tema: 'tema1', texto: 'v2', revisionEsperada: 1 });
    expect(res.ok).toBe(true);
    const nota = leerNota(almacen, 'tema1');
    expect(nota?.revision).toBe(2);
    expect(nota?.texto).toBe('v2');
  });
});
