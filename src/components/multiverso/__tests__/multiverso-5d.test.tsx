import { describe, it, expect } from 'vitest';
import { plantillas } from '../../../lib/ramas4d/plantillas/todas';

describe('Multiverso 5D - Plantillas', () => {
  it('debería contener las plantillas requeridas', () => {
    expect(plantillas).toHaveProperty('Educacion');
    expect(plantillas).toHaveProperty('Cerebros');
  });

  it('debería tener la estructura correcta de Educación', () => {
    expect(plantillas.Educacion.id).toBe('Educacion');
    expect(plantillas.Educacion.nombre).toBe('Educación');
  });
});
