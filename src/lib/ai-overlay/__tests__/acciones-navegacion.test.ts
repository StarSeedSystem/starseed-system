// src/lib/ai-overlay/__tests__/acciones-navegacion.test.ts
import { describe, it, expect } from 'vitest';
import { detectarNavegacion, RUTAS_NAVIGACION } from '../acciones-navegacion';

describe('CAL1218J-d2: Navegación al Calendario', () => {
  describe('detectarNavegacion - ruta de calendario', () => {
    it('navega a /calendario cuando se dice "abre calendario"', () => {
      const resultado = detectarNavegacion('abre calendario');
      expect(resultado).toEqual({
        path: '/calendario',
        label: 'Calendario',
      });
    });

    it('navega a /calendario cuando se dice "abre el calendario"', () => {
      const resultado = detectarNavegacion('abre el calendario');
      expect(resultado).toEqual({
        path: '/calendario',
        label: 'Calendario',
      });
    });

    it('navega a /calendario cuando se dice "ve a calendario"', () => {
      const resultado = detectarNavegacion('ve a calendario');
      expect(resultado).toEqual({
        path: '/calendario',
        label: 'Calendario',
      });
    });

    it('navega a /calendario cuando se dice "abre sincrómetro"', () => {
      const resultado = detectarNavegacion('abre sincrómetro');
      expect(resultado).toEqual({
        path: '/calendario',
        label: 'Calendario',
      });
    });

    it('navega a /calendario cuando se dice "abre sincrotema"', () => {
      const resultado = detectarNavegacion('abre sincrotema');
      expect(resultado).toEqual({
        path: '/calendario',
        label: 'Calendario',
      });
    });

    it('navega a /calendario cuando se dice "llevame al sincrómetro"', () => {
      const resultado = detectarNavegacion('llevame al sincrómetro');
      expect(resultado).toEqual({
        path: '/calendario',
        label: 'Calendario',
      });
    });
  });

  describe('detectarNavegacion - otras rutas', () => {
    it('navega a /hub cuando se dice "abre hub"', () => {
      const resultado = detectarNavegacion('abre hub');
      expect(resultado).toEqual({
        path: '/hub',
        label: 'Hub',
      });
    });

    it('navega a /dashboard cuando se dice "abre inicio"', () => {
      const resultado = detectarNavegacion('abre inicio');
      expect(resultado).toEqual({
        path: '/dashboard',
        label: 'Dashboard',
      });
    });
  });

  describe('detectarNavegacion - sin coincidencia', () => {
    it('retorna null cuando no hay verbo de navegación', () => {
      const resultado = detectarNavegacion('calendario');
      expect(resultado).toBeNull();
    });

    it('retorna null cuando no hay coincidencia', () => {
      const resultado = detectarNavegacion('hola mundo');
      expect(resultado).toBeNull();
    });
  });

  describe('RUTAS_NAVIGACION - calendario', () => {
    it('contiene la ruta correcta para calendario', () => {
      const calendarioRoute = RUTAS_NAVIGACION.find(r => r.label === 'Calendario');
      expect(calendarioRoute).toBeDefined();
      expect(calendarioRoute?.path).toBe('/calendario');
      expect(calendarioRoute?.match.test('abre calendario')).toBe(true);
      expect(calendarioRoute?.match.test('abre sincrómetro')).toBe(true);
    });

    it('no tiene la ruta antigua /hub?tab=calendar', () => {
      const rutaAntigua = RUTAS_NAVIGACION.find(r => r.path === '/hub?tab=calendar');
      expect(rutaAntigua).toBeUndefined();
    });
  });
});