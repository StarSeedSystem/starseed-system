import { describe, it, expect } from 'vitest';
import { inicializarCapasCuenta, actualizarCapasCuenta, obtenerEstadoCapa, obtenerBadges, tieneContenido } from '../capas-cuenta';
import type { EntityRef } from '@/lib/sync/entity-state';

describe('capas-cuenta', () => {
  const uid = 'test-user-123';
  const ref: EntityRef = { kind: 'user', id: uid };

  it('inicializarCapasCuenta crea el estado base', () => {
    const state = inicializarCapasCuenta(uid);
    expect(state.capas).toHaveLength(1);
    expect(state.capas[0].id).toBe('produccion-starseed-semilla');
    expect(state.capas[0].nombre).toBe('Producción StarSeed');
    expect(state.sincronizacion).toBe('detenida');
  });

  it('actualizarCapasCuenta retorna capas sin error', async () => {
    const result = await actualizarCapasCuenta(ref);
    expect(result.ok).toBe(true);
    expect(result.capas).toBeDefined();
    expect(result.capas?.length).toBeGreaterThan(0);
  });

  it('obtenerEstadoCapa retorna el estado correcto', () => {
    expect(obtenerEstadoCapa({ id: '1', nombre: 'test', categoria: 'test', etapa: '', archivo: '', origen: 'magentabox' as const, estado: 'en-linea' as const })).toBe('sin-nodo');
    expect(obtenerEstadoCapa({ id: '1', nombre: 'test', categoria: 'test', etapa: '', archivo: '', origen: 'drive' as const, estado: 'en-linea' as const })).toBe('sin-drive');
    expect(obtenerEstadoCapa({ id: '1', nombre: 'test', categoria: 'test', etapa: '', archivo: '', origen: 'ambos' as const, estado: 'en-linea' as const })).toBe('en-linea');
    expect(obtenerEstadoCapa({ id: '1', nombre: 'test', categoria: 'test', etapa: '', archivo: '', origen: 'difiere' as const, estado: 'difiere' as const })).toBe('difiere');
  });

  it('obtenerBadges incluye las etiquetas correctas', () => {
    expect(obtenerBadges({ id: '1', nombre: 'test', categoria: 'test', etapa: '', archivo: '', origen: 'magentabox' as const, estado: 'en-linea' as const })).toContain('Maggabox');
    expect(obtenerBadges({ id: '1', nombre: 'test', categoria: 'test', etapa: '', archivo: '', origen: 'drive' as const, estado: 'en-linea' as const })).toContain('Drive');
    expect(obtenerBadges({ id: '1', nombre: 'test', categoria: 'test', etapa: '', archivo: '', origen: 'ambos' as const, estado: 'en-linea' as const })).toContain('ambos');
    expect(obtenerBadges({ id: '1', nombre: 'test', categoria: 'test', etapa: '', archivo: '', origen: 'difiere' as const, estado: 'difiere' as const })).toContain('difiere');
  });

  it('tieneContenido retorna falso cuando no hay contenido', () => {
    expect(tieneContenido({ id: '1', nombre: 'test', categoria: 'test', etapa: '', archivo: '', origen: 'magentabox' as const, estado: 'sin-nodo' as const })).toBe(false);
    expect(tieneContenido({ id: '1', nombre: 'test', categoria: 'test', etapa: '', archivo: '', origen: 'drive' as const, estado: 'sin-drive' as const })).toBe(false);
    expect(tieneContenido({ id: '1', nombre: 'test', categoria: 'test', etapa: '', archivo: '', origen: 'ambos' as const, estado: 'en-linea' as const, maggaboxLink: 'test', driveLink: 'test' })).toBe(true);
  });
});