import { describe, expect, it } from 'vitest';
import { etiquetaEnlaceNuevaPestana, AVISO_PESTANA_NUEVA } from '@/lib/onboarding/aviso-pestana';

/**
 * SPR092933b — Anunciar apertura en nueva pestaña
 * 
 * La función etiquetaEnlaceNuevaPestana se usa en page.tsx para añadir
 * un aria-label accesible a enlaces con target="_blank" que abren páginas
 * externas. Esto informa a usuarios de lectores de pantalla que el contexto
 * cambiará a una pestaña nueva.
 */
describe('etiquetaEnlaceNuevaPestana', () => {
  it('añade el aviso de pestaña nueva al texto del enlace', () => {
    const resultado = etiquetaEnlaceNuevaPestana('Visitar Dashboard');
    expect(resultado).toBe('Visitar Dashboard (se abre en una pestaña nueva)');
    expect(resultado.startsWith('Visitar Dashboard')).toBe(true);
  });

  it('añade el aviso al texto del enlace Astraura AI', () => {
    const resultado = etiquetaEnlaceNuevaPestana('Abrir Astraura AI');
    expect(resultado).toBe('Abrir Astraura AI (se abre en una pestaña nueva)');
    expect(resultado.startsWith('Abrir Astraura AI')).toBe(true);
  });

  it('añade el aviso al texto "Visitar"', () => {
    const resultado = etiquetaEnlaceNuevaPestana('Visitar');
    expect(resultado).toBe(`Visitar ${AVISO_PESTANA_NUEVA}`);
  });

  it('no duplica el aviso si el texto ya lo contiene', () => {
    const texto = `Abrir ${AVISO_PESTANA_NUEVA}`;
    expect(etiquetaEnlaceNuevaPestana(texto)).toBe(texto);
  });

  it('mantiene el aviso entre paréntesis para aclaración', () => {
    expect(AVISO_PESTANA_NUEVA).toBe('(se abre en una pestaña nueva)');
  });
});