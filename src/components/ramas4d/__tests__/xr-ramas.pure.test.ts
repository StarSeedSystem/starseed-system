import { describe, it, expect } from 'vitest';
import {
  DISTANCIA_SELECCION,
  topesXR,
  seleccionarVisiblesXR,
  panelDetalleDe,
  posicionPanelFlotante,
  nodoVisibleEnCapas,
  agruparPorGrupoVisual,
  grupoDe,
  radioCuerpo,
} from '../xr-ramas.pure';
import type { Cuerpo } from '../nodos-instanciados';
import type { Nodo } from '@/lib/ramas4d/modelo';
import { crearGrafo, anadirNodo } from '@/lib/ramas4d/modelo';

function cuerpo(id: string, tipo: string, peso = 1, pos: [number, number, number] = [0, 0, 0]): Cuerpo {
  return { id, tipo, titulo: id, peso, pos };
}

function nodo(id: string, overrides: Partial<Nodo> = {}): Nodo {
  const g = crearGrafo();
  anadirNodo(g, {
    id,
    tipo: 'archivo',
    titulo: id,
    formato: 'texto',
    ref: `/x/${id}`,
    alcance: 'publico',
    dueno: 'yo',
    capas: [],
    t_creado: Date.now(),
    t_actividad: Date.now(),
    peso: 1,
    etiquetas: [],
    ...overrides,
  });
  return g.nodos.get(id)!;
}

describe('xr-ramas pure functions', () => {
  describe('DISTANCIA_SELECCION', () => {
    it('tiene distancias coherentes por modo', () => {
      expect(DISTANCIA_SELECCION['vr-inmersivo']).toBe(12);
      expect(DISTANCIA_SELECCION['ar-passthrough']).toBe(8);
      expect(DISTANCIA_SELECCION['ar-mano']).toBe(5);
      expect(DISTANCIA_SELECCION['3d-pantalla']).toBe(20);
    });
    it('VR tiene mayor alcance que AR', () => {
      expect(DISTANCIA_SELECCION['vr-inmersivo']).toBeGreaterThan(DISTANCIA_SELECCION['ar-passthrough']);
      expect(DISTANCIA_SELECCION['ar-passthrough']).toBeGreaterThan(DISTANCIA_SELECCION['ar-mano']);
    });
  });

  describe('topesXR', () => {
    it('reduce topes respecto a pantalla para VR', () => {
      const pantalla = topesXR('media', '3d-pantalla');
      const vr = topesXR('media', 'vr-inmersivo');
      expect(vr.maxCuerpos).toBeLessThan(pantalla.maxCuerpos);
      expect(vr.maxAristas).toBeLessThan(pantalla.maxAristas);
    });
    it('AR passthrough tiene más topes que VR', () => {
      const vr = topesXR('media', 'vr-inmersivo');
      const ar = topesXR('media', 'ar-passthrough');
      expect(ar.maxCuerpos).toBeGreaterThan(vr.maxCuerpos);
    });
    it('AR mano tiene menos topes que passthrough', () => {
      const ar = topesXR('media', 'ar-passthrough');
      const mano = topesXR('media', 'ar-mano');
      expect(mano.maxCuerpos).toBeLessThan(ar.maxCuerpos);
    });
    it('nunca devuelve cuadros negativos', () => {
      for (const modo of ['vr-inmersivo', 'ar-passthrough', 'ar-mano', '3d-pantalla'] as const) {
        const t = topesXR('baja', modo);
        expect(t.cuadros).toBeGreaterThanOrEqual(0);
      }
    });
    it('mapea niveles correctamente', () => {
      expect(topesXR('alta', '3d-pantalla').maxCuerpos).toBeGreaterThan(topesXR('baja', '3d-pantalla').maxCuerpos);
      expect(topesXR('maxima', '3d-pantalla').maxCuerpos).toBeGreaterThanOrEqual(topesXR('alta', '3d-pantalla').maxCuerpos);
    });
  });

  describe('seleccionarVisiblesXR', () => {
    it('respeta el tope máximo de cuerpos', () => {
      const cuerpos = Array.from({ length: 100 }, (_, i) => cuerpo(`n${i}`, 'archivo', 1, [i, 0, 0]));
      const topes = { maxCuerpos: 10, maxAristas: 50, maxParticulas: 100, maxEtiquetas: 10, cuadros: 60 };
      const visibles = seleccionarVisiblesXR(cuerpos, topes, null);
      expect(visibles.length).toBeLessThanOrEqual(10);
    });
    it('fuerza la inclusión del seleccionado aunque exceda el tope', () => {
      const cuerpos = Array.from({ length: 100 }, (_, i) => cuerpo(`n${i}`, 'archivo', 1, [i, 0, 0]));
      const topes = { maxCuerpos: 5, maxAristas: 50, maxParticulas: 100, maxEtiquetas: 10, cuadros: 60 };
      const visibles = seleccionarVisiblesXR(cuerpos, topes, 'n99');
      expect(visibles.some((c) => c.id === 'n99')).toBe(true);
    });
    it('devuelve array vacío si no hay cuerpos', () => {
      const topes = { maxCuerpos: 10, maxAristas: 50, maxParticulas: 100, maxEtiquetas: 10, cuadros: 60 };
      expect(seleccionarVisiblesXR([], topes, null)).toEqual([]);
    });
  });

  describe('panelDetalleDe', () => {
    it('extrae los campos relevantes del nodo', () => {
      const n = nodo('test-1', { tipo: 'neurona', formato: 'imagen', alcance: 'privado', ref: '/neurona/test-1' });
      const panel = panelDetalleDe(n, [1, 2, 3]);
      expect(panel.id).toBe('test-1');
      expect(panel.titulo).toBe('test-1');
      expect(panel.tipo).toBe('neurona');
      expect(panel.formato).toBe('imagen');
      expect(panel.alcance).toBe('privado');
      expect(panel.ref).toBe('/neurona/test-1');
      expect(panel.posicion).toEqual([1, 2, 3]);
    });
  });

  describe('posicionPanelFlotante', () => {
    it('coloca el panel delante de la cabeza a la distancia dada', () => {
      const pos = posicionPanelFlotante([0, 1.6, 0], [0, 0, -1], 1.5, 1.6);
      expect(pos[0]).toBeCloseTo(0);
      expect(pos[1]).toBeCloseTo(1.5); // Math.max(alturaOjos - 0.1, 1.45) = 1.5
      expect(pos[2]).toBeCloseTo(-1.5);
    });
    it('no baja el panel por debajo de alturaOjos - 0.1', () => {
      const pos = posicionPanelFlotante([0, 1.6, 0], [0, -1, 0], 1.5, 1.6);
      expect(pos[1]).toBeGreaterThanOrEqual(1.5);
    });
    it('usa alturaOjos por defecto', () => {
      const pos = posicionPanelFlotante([0, 1.6, 0], [0, 0, -1], 1.0);
      expect(pos[1]).toBeCloseTo(1.5);
    });
  });

  describe('nodoVisibleEnCapas', () => {
    it('muestra todos si no hay capas filtradas', () => {
      const n = nodo('test', { capas: ['capa1', 'capa2'] });
      expect(nodoVisibleEnCapas(n, [])).toBe(true);
    });
    it('muestra si alguna capa coincide', () => {
      const n = nodo('test', { capas: ['capa1', 'capa2'] });
      expect(nodoVisibleEnCapas(n, ['capa1'])).toBe(true);
      expect(nodoVisibleEnCapas(n, ['capa2'])).toBe(true);
    });
    it('oculta si ninguna capa coincide', () => {
      const n = nodo('test', { capas: ['capa1', 'capa2'] });
      expect(nodoVisibleEnCapas(n, ['capa3'])).toBe(false);
    });
    it('coincide por prefijo', () => {
      const n = nodo('test', { capas: ['educacion:primaria', 'educacion:secundaria'] });
      expect(nodoVisibleEnCapas(n, ['educacion'])).toBe(true);
    });
  });

  describe('agruparPorGrupoVisual', () => {
    it('agrupa por grupo visual', () => {
      const cuerpos = [
        cuerpo('n1', 'neurona', 1, [0, 0, 0]),
        cuerpo('n2', 'cerebro', 1, [1, 0, 0]),
        cuerpo('n3', 'archivo', 1, [2, 0, 0]),
        cuerpo('n4', 'agente', 1, [3, 0, 0]),
      ];
      const grupos = agruparPorGrupoVisual(cuerpos);
      expect(grupos.get('estrella')?.length).toBe(1);
      expect(grupos.get('galaxia')?.length).toBe(1);
      expect(grupos.get('planeta')?.length).toBe(1);
      expect(grupos.get('cometa')?.length).toBe(1);
    });
    it('devuelve Map vacío si no hay cuerpos', () => {
      expect(agruparPorGrupoVisual([]).size).toBe(0);
    });
  });

  describe('grupoDe', () => {
    it('mapea tipos a grupos correctos', () => {
      expect(grupoDe('neurona')).toBe('estrella');
      expect(grupoDe('cerebro')).toBe('galaxia');
      expect(grupoDe('proyecto')).toBe('galaxia');
      expect(grupoDe('carpeta')).toBe('sistema');
      expect(grupoDe('archivo')).toBe('planeta');
      expect(grupoDe('agente')).toBe('cometa');
      expect(grupoDe('entidad')).toBe('constelacion');
      expect(grupoDe('desconocido')).toBe('planeta');
    });
  });

  describe('radioCuerpo', () => {
    it('usa PHI cuando está activo', () => {
      const PHI = 1.618;
      const rNormal = radioCuerpo(1, false);
      const rActivo = radioCuerpo(1, true);
      expect(rActivo).toBeCloseTo(rNormal * PHI);
    });
    it('radio base crece con peso', () => {
      expect(radioCuerpo(0, false)).toBeLessThan(radioCuerpo(1, false));
    });
    it('peso se clampa entre 0 y 1', () => {
      expect(radioCuerpo(-1, false)).toBe(radioCuerpo(0, false));
      expect(radioCuerpo(2, false)).toBe(radioCuerpo(1, false));
    });
  });
});