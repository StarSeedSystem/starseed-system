import { describe, it, expect } from 'vitest';
import {
  detectarAgrupaciones,
  sugerirEtiquetasFaltantes,
  sugerirEnlacesFaltantes,
  detectarDuplicados,
  aprenderDeUso,
  AcomodoSugerencia,
  type SugerenciaAcomodo,
  type PesosVista,
} from '../acomodo-inteligente';
import { Nodo, Grafo4D, crearGrafo, anadirNodo, anadirArista } from '../modelo';

function crearNodoBase(overrides: Partial<Nodo> = {}): Nodo {
  return {
    id: 'n1',
    titulo: 'Test',
    tipo: 'archivo',
    formato: 'texto',
    ref: '/test',
    alcance: 'privado',
    dueno: 'user1',
    capas: [],
    t_creado: 1000,
    t_actividad: 1000,
    peso: 1.0,
    etiquetas: [],
    ...overrides,
  };
}

function crearGrafoDePrueba(nodos: Nodo[], aristas: Parameters<typeof anadirArista>[1][] = []): Grafo4D {
  const grafo = crearGrafo();
  for (const nodo of nodos) {
    anadirNodo(grafo, nodo);
  }
  for (const arista of aristas) {
    anadirArista(grafo, arista);
  }
  return grafo;
}

describe('detectarAgrupaciones', () => {
  it('agrupa nodos por tema común', () => {
    const grafo = crearGrafoDePrueba([
      crearNodoBase({ id: 'n1', tema: 'ciencia', titulo: 'Física' }),
      crearNodoBase({ id: 'n2', tema: 'ciencia', titulo: 'Química' }),
      crearNodoBase({ id: 'n3', tema: 'arte', titulo: 'Pintura' }),
    ]);
    const sugerencias = detectarAgrupaciones(grafo);
    expect(sugerencias.some(s => s.tipo === 'agrupacion' && s.detalle.includes('ciencia'))).toBe(true);
  });

  it('agrupa nodos por categoría común', () => {
    const grafo = crearGrafoDePrueba([
      crearNodoBase({ id: 'n1', categoria: 'curso', titulo: 'Matemáticas' }),
      crearNodoBase({ id: 'n2', categoria: 'curso', titulo: 'Historia' }),
      crearNodoBase({ id: 'n3', categoria: 'proyecto', titulo: 'Web' }),
    ]);
    const sugerencias = detectarAgrupaciones(grafo);
    expect(sugerencias.some(s => s.tipo === 'agrupacion' && s.detalle.includes('curso'))).toBe(true);
  });

  it('devuelve array vacío para grafo sin nodos', () => {
    const grafo = crearGrafo();
    const sugerencias = detectarAgrupaciones(grafo);
    expect(sugerencias.length).toBe(0);
  });
});

describe('sugerirEtiquetasFaltantes', () => {
  it('sugiere etiquetas basadas en nodos similares', () => {
    const grafo = crearGrafoDePrueba([
      crearNodoBase({ id: 'n1', etiquetas: ['importante', 'urgente'], titulo: 'Tarea 1' }),
      crearNodoBase({ id: 'n2', etiquetas: ['importante'], titulo: 'Tarea 2' }),
      crearNodoBase({ id: 'n3', etiquetas: [], titulo: 'Tarea 3' }),
    ]);
    const sugerencias = sugerirEtiquetasFaltantes(grafo);
    expect(sugerencias.some(s => s.tipo === 'etiqueta' && s.detalle.includes('urgente'))).toBe(true);
  });

  it('no sugiere etiquetas que ya tiene el nodo', () => {
    const grafo = crearGrafoDePrueba([
      crearNodoBase({ id: 'n1', etiquetas: ['completo'], titulo: 'Tarea 1' }),
      crearNodoBase({ id: 'n2', etiquetas: ['completo', 'revisado'], titulo: 'Tarea 2' }),
    ]);
    const sugerencias = sugerirEtiquetasFaltantes(grafo);
    const sugerenciasN1 = sugerencias.filter(s => s.tipo === 'etiqueta' && s.nodoId === 'n1');
    expect(sugerenciasN1.some(s => s.detalle.includes('completo'))).toBe(false);
  });
});

describe('sugerirEnlacesFaltantes', () => {
  it('sugiere enlaces entre nodos con misma temática sin conexión', () => {
    const grafo = crearGrafoDePrueba([
      crearNodoBase({ id: 'n1', tema: 'ciencia', titulo: 'Física' }),
      crearNodoBase({ id: 'n2', tema: 'ciencia', titulo: 'Química' }),
      crearNodoBase({ id: 'n3', tema: 'arte', titulo: 'Pintura' }),
    ]);
    const sugerencias = sugerirEnlacesFaltantes(grafo);
    expect(sugerencias.some(s => s.tipo === 'enlace' && s.nodoId === 'n1' && s.detalle.includes('Química'))).toBe(true);
  });

  it('no sugiere enlaces que ya existen', () => {
    const grafo = crearGrafoDePrueba([
      crearNodoBase({ id: 'n1', tema: 'ciencia', titulo: 'Física' }),
      crearNodoBase({ id: 'n2', tema: 'ciencia', titulo: 'Química' }),
    ], [
      { de: 'n1', a: 'n2', tipo: 'relaciona', t: Date.now(), intensidad: 1 },
    ]);
    const sugerencias = sugerirEnlacesFaltantes(grafo);
    expect(sugerencias.filter(s => s.tipo === 'enlace').length).toBe(0);
  });
});

describe('detectarDuplicados', () => {
  it('detecta nodos con título y referencia idénticos', () => {
    const grafo = crearGrafoDePrueba([
      crearNodoBase({ id: 'n1', titulo: 'Documento', ref: '/doc1' }),
      crearNodoBase({ id: 'n2', titulo: 'Documento', ref: '/doc1' }),
      crearNodoBase({ id: 'n3', titulo: 'Otro', ref: '/doc2' }),
    ]);
    const sugerencias = detectarDuplicados(grafo);
    expect(sugerencias.some(s => s.tipo === 'duplicado' && s.nodoId === 'n2')).toBe(true);
  });

  it('no marca como duplicado nodos con mismo título pero distinta ref', () => {
    const grafo = crearGrafoDePrueba([
      crearNodoBase({ id: 'n1', titulo: 'Documento', ref: '/doc1' }),
      crearNodoBase({ id: 'n2', titulo: 'Documento', ref: '/doc2' }),
    ]);
    const sugerencias = detectarDuplicados(grafo);
    expect(sugerencias.filter(s => s.tipo === 'duplicado').length).toBe(0);
  });
});

describe('aprenderDeUso', () => {
  it('aumenta peso entre nodos usados juntos', () => {
    const pesos: PesosVista = {};
    const grafo = crearGrafoDePrueba([
      crearNodoBase({ id: 'n1', titulo: 'A' }),
      crearNodoBase({ id: 'n2', titulo: 'B' }),
      crearNodoBase({ id: 'n3', titulo: 'C' }),
    ]);
    const nuevosPesos = aprenderDeUso(grafo, ['n1', 'n2'], pesos);
    const clave = 'n1|n2';
    expect(nuevosPesos[clave]).toBeGreaterThan(0);
  });

  it('no modifica pesos para nodos no usados juntos', () => {
    const pesos: PesosVista = { 'n1|n3': 5 };
    const grafo = crearGrafoDePrueba([
      crearNodoBase({ id: 'n1', titulo: 'A' }),
      crearNodoBase({ id: 'n2', titulo: 'B' }),
      crearNodoBase({ id: 'n3', titulo: 'C' }),
    ]);
    const nuevosPesos = aprenderDeUso(grafo, ['n1', 'n2'], pesos);
    expect(nuevosPesos['n1|n3']).toBe(5);
  });
});

describe('AcomodoSugerencia (integración)', () => {
  it('genera sugerencias completas para un grafo típico', () => {
    const grafo = crearGrafoDePrueba([
      crearNodoBase({ id: 'n1', tema: 'ciencia', categoria: 'curso', etiquetas: ['importante'], titulo: 'Física' }),
      crearNodoBase({ id: 'n2', tema: 'ciencia', categoria: 'curso', etiquetas: [], titulo: 'Química' }),
      crearNodoBase({ id: 'n3', tema: 'arte', categoria: 'proyecto', etiquetas: ['importante'], titulo: 'Pintura' }),
    ]);
    const sugerencias = AcomodoSugerencia(grafo);
    expect(sugerencias.length).toBeGreaterThan(0);
    expect(sugerencias.some(s => s.tipo === 'agrupacion')).toBe(true);
  });

  it('respeta la privacidad: no sugiere nada de nodos ajenos no visibles', () => {
    const grafo = crearGrafoDePrueba([
      crearNodoBase({ id: 'n1', dueno: 'yo', titulo: 'Mio' }),
      crearNodoBase({ id: 'n2', dueno: 'otro', alcance: 'privado', titulo: 'Ajeno' }),
    ]);
    const sugerencias = AcomodoSugerencia(grafo, { dueno: 'yo' });
    expect(sugerencias.some(s => s.nodoId === 'n2')).toBe(false);
  });
});