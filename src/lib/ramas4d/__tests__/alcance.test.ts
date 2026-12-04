import { describe, it, expect } from 'vitest';
import { visiblePara, podarGrafo, Observador } from '../alcance';
import { filtrarGrafoPorCapasQuintaDimension } from '../capas';
import { AlcanceNodo, Arista, Grafo4D, Nodo } from '../modelo';

function crearNodo(id: string, alcance: AlcanceNodo, dueno: string): Nodo {
  return {
    id,
    tipo: 'archivo',
    titulo: `Nodo ${id}`,
    formato: 'texto',
    ref: `/${id}`,
    alcance,
    dueno,
    capas: [],
    t_creado: 1000,
    t_actividad: 1000,
    peso: 1,
    etiquetas: [],
  };
}

function crearObservador(id: string, extras: Partial<Observador> = {}): Observador {
  return { id, ...extras };
}

function crearGrafo(nodos: Nodo[], aristas: Arista[] = []): Grafo4D {
  return {
    nodos: new Map(nodos.map((nodo) => [nodo.id, nodo])),
    aristas,
    ramas: new Map(),
  };
}

function crearNodoConCapas(id: string, alcance: AlcanceNodo, dueno: string, capas: string[]): Nodo {
  return {
    ...crearNodo(id, alcance, dueno),
    capas,
  };
}

type Rol = 'dueno' | 'contacto' | 'grupo' | 'comunidad' | 'extrano';

interface CasoPrivacidad {
  alcance: AlcanceNodo;
  dueno: string;
  esperado: Record<Rol, boolean>;
}

const CASOS: CasoPrivacidad[] = [
  {
    alcance: 'privado',
    dueno: 'ajeno',
    esperado: { dueno: true, contacto: false, grupo: false, comunidad: false, extrano: false },
  },
  {
    alcance: 'contactos',
    dueno: 'ajeno',
    esperado: { dueno: true, contacto: true, grupo: false, comunidad: false, extrano: false },
  },
  {
    alcance: 'grupo',
    dueno: 'grupo-a',
    esperado: { dueno: true, contacto: false, grupo: true, comunidad: false, extrano: false },
  },
  {
    alcance: 'comunidad',
    dueno: 'comunidad-a',
    esperado: { dueno: true, contacto: false, grupo: false, comunidad: true, extrano: false },
  },
  {
    alcance: 'publico',
    dueno: 'ajeno',
    esperado: { dueno: true, contacto: true, grupo: true, comunidad: true, extrano: true },
  },
];

const OBSERVADORES: Record<Exclude<Rol, 'dueno'>, Observador> = {
  contacto: crearObservador('yo', { contactos: ['ajeno'] }),
  grupo: crearObservador('yo', { grupos: new Set(['grupo-a']) }),
  comunidad: crearObservador('yo', { comunidades: ['comunidad-a'] }),
  extrano: crearObservador('yo'),
};

describe('visiblePara: regla de privacidad', () => {
  it('cada alcance se abre solo a quien le corresponde (dueño, contacto, grupo, comunidad, extraño)', () => {
    for (const caso of CASOS) {
      const nodo = crearNodo('n1', caso.alcance, caso.dueno);
      expect(visiblePara(nodo, crearObservador(caso.dueno))).toBe(caso.esperado.dueno);
      expect(visiblePara(nodo, OBSERVADORES.contacto)).toBe(caso.esperado.contacto);
      expect(visiblePara(nodo, OBSERVADORES.grupo)).toBe(caso.esperado.grupo);
      expect(visiblePara(nodo, OBSERVADORES.comunidad)).toBe(caso.esperado.comunidad);
      expect(visiblePara(nodo, OBSERVADORES.extrano)).toBe(caso.esperado.extrano);
    }
  });

  it('lo privado ajeno no aparece ni para sus contactos', () => {
    const nodo = crearNodo('n1', 'privado', 'ajeno');
    expect(visiblePara(nodo, OBSERVADORES.contacto)).toBe(false);
    expect(visiblePara(nodo, OBSERVADORES.extrano)).toBe(false);
  });

  it('el dueño ve lo suyo en cualquier alcance', () => {
    const alcances: AlcanceNodo[] = ['privado', 'contactos', 'grupo', 'comunidad', 'publico'];
    for (const alcance of alcances) {
      expect(visiblePara(crearNodo('n1', alcance, 'yo'), crearObservador('yo'))).toBe(true);
    }
  });

  it('acepta los identificadores del observador como lista o como conjunto', () => {
    const nodo = crearNodo('n1', 'contactos', 'ajeno');
    expect(visiblePara(nodo, crearObservador('yo', { contactos: new Set(['ajeno']) }))).toBe(true);
    expect(visiblePara(nodo, crearObservador('yo', { contactos: ['otro'] }))).toBe(false);
  });

  it('un observador anónimo solo ve lo público', () => {
    const anonimo = crearObservador('');
    expect(visiblePara(crearNodo('n1', 'publico', 'ajeno'), anonimo)).toBe(true);
    expect(visiblePara(crearNodo('n2', 'privado', 'ajeno'), anonimo)).toBe(false);
    expect(visiblePara(crearNodo('n3', 'contactos', 'ajeno'), anonimo)).toBe(false);
    expect(visiblePara(crearNodo('n4', 'grupo', 'grupo-a'), anonimo)).toBe(false);
    expect(visiblePara(crearNodo('n5', 'comunidad', 'comunidad-a'), anonimo)).toBe(false);
  });
});

describe('podarGrafo: poda por alcance', () => {
  const observador = crearObservador('yo', {
    contactos: ['ajeno'],
    grupos: new Set(['grupo-a']),
    comunidades: ['comunidad-a'],
  });

  it('quita lo privado ajeno y no lo cuenta', () => {
    const grafo = crearGrafo([
      crearNodo('propio', 'privado', 'yo'),
      crearNodo('privado-ajeno', 'privado', 'ajeno'),
      crearNodo('contacto', 'contactos', 'ajeno'),
      crearNodo('grupo', 'grupo', 'grupo-a'),
      crearNodo('comunidad', 'comunidad', 'comunidad-a'),
      crearNodo('publico', 'publico', 'ajeno'),
    ]);

    const resultado = podarGrafo(grafo, observador);

    expect(Array.from(resultado.nodos.keys())).toEqual([
      'propio',
      'contacto',
      'grupo',
      'comunidad',
      'publico',
    ]);
    expect(resultado.nodos.size).toBe(5);
    expect(resultado.nodos.has('privado-ajeno')).toBe(false);
  });

  it('una arista visible nunca revela un nodo invisible', () => {
    const grafo = crearGrafo(
      [
        crearNodo('publico', 'publico', 'ajeno'),
        crearNodo('privado-ajeno', 'privado', 'ajeno'),
        crearNodo('contacto', 'contactos', 'ajeno'),
      ],
      [
        { de: 'publico', a: 'privado-ajeno', tipo: 'cita', t: 1, intensidad: 1 },
        { de: 'publico', a: 'contacto', tipo: 'cita', t: 2, intensidad: 1 },
      ]
    );

    const resultado = podarGrafo(grafo, observador);

    expect(resultado.aristas).toEqual([
      { de: 'publico', a: 'contacto', tipo: 'cita', t: 2, intensidad: 1 },
    ]);
    for (const arista of resultado.aristas) {
      expect(resultado.nodos.has(arista.de)).toBe(true);
      expect(resultado.nodos.has(arista.a)).toBe(true);
    }
  });

  it('las ramas conservan solo los hijos visibles y jamás un padre invisible', () => {
    const grafo = crearGrafo([
      crearNodo('propio', 'privado', 'yo'),
      crearNodo('contacto', 'contactos', 'ajeno'),
      crearNodo('privado-ajeno', 'privado', 'ajeno'),
    ]);
    grafo.ramas.set('propio', ['contacto', 'privado-ajeno']);
    grafo.ramas.set('privado-ajeno', ['contacto']);

    const resultado = podarGrafo(grafo, observador);

    expect(resultado.ramas.get('propio')).toEqual(['contacto']);
    expect(resultado.ramas.has('privado-ajeno')).toBe(false);
    expect(grafo.ramas.get('propio')).toEqual(['contacto', 'privado-ajeno']);
  });
});

describe('filtrarGrafoPorCapasQuintaDimension: filtro por capas y privacidad', () => {
  const observador = crearObservador('yo', {
    contactos: ['ajeno'],
    grupos: new Set(['grupo-a']),
    comunidades: ['comunidad-a'],
  });

  it('filtra por capa de sistema (politico, educativo, etc.)', () => {
    const grafo = crearGrafo([
      crearNodoConCapas('n1', 'publico', 'ajeno', ['sistema-politico']),
      crearNodoConCapas('n2', 'publico', 'ajeno', ['sistema-educativo']),
      crearNodoConCapas('n3', 'publico', 'ajeno', ['sistema-cultural']),
    ]);

    const resultado = filtrarGrafoPorCapasQuintaDimension(grafo, { sistema: ['politico'] });
    expect(resultado.nodos.size).toBe(1);
    expect(resultado.nodos.has('n1')).toBe(true);
    expect(resultado.nodos.has('n2')).toBe(false);
    expect(resultado.nodos.has('n3')).toBe(false);
  });

  it('filtra por capa de conciencia (individual, colectiva, universal)', () => {
    const grafo = crearGrafo([
      crearNodoConCapas('n1', 'publico', 'ajeno', ['conciencia-individual']),
      crearNodoConCapas('n2', 'publico', 'ajeno', ['conciencia-colectiva']),
      crearNodoConCapas('n3', 'publico', 'ajeno', ['conciencia-universal']),
    ]);

    const resultado = filtrarGrafoPorCapasQuintaDimension(grafo, { conciencia: ['colectiva'] });
    expect(resultado.nodos.size).toBe(1);
    expect(resultado.nodos.has('n2')).toBe(true);
  });

  it('filtra por alcance como capa (privado, contactos, grupo, comunidad, publico)', () => {
    const grafo = crearGrafo([
      crearNodoConCapas('n1', 'publico', 'ajeno', ['alcance-publico']),
      crearNodoConCapas('n2', 'publico', 'ajeno', ['alcance-grupo']),
    ]);

    const resultado = filtrarGrafoPorCapasQuintaDimension(grafo, { alcance: ['grupo'] });
    expect(resultado.nodos.has('n1')).toBe(false);
    expect(resultado.nodos.has('n2')).toBe(true);
  });

  it('aplica primero la poda de privacidad y luego el filtro de capas', () => {
    const grafo = crearGrafo([
      crearNodoConCapas('privado-ajeno', 'privado', 'ajeno', ['sistema-politico']),
      crearNodoConCapas('contacto', 'contactos', 'ajeno', ['sistema-politico']),
      crearNodoConCapas('grupo', 'grupo', 'grupo-a', ['sistema-politico']),
      crearNodoConCapas('publico', 'publico', 'ajeno', ['sistema-politico']),
    ]);

    const resultado = filtrarGrafoPorCapasQuintaDimension(grafo, { sistema: ['politico'] }, observador);
    expect(resultado.nodos.size).toBe(3);
    expect(resultado.nodos.has('privado-ajeno')).toBe(false);
    expect(resultado.nodos.has('contacto')).toBe(true);
    expect(resultado.nodos.has('grupo')).toBe(true);
    expect(resultado.nodos.has('publico')).toBe(true);
  });

  it('filtra por múltiples valores en una capa (OR)', () => {
    const grafo = crearGrafo([
      crearNodoConCapas('n1', 'publico', 'ajeno', ['sistema-politico']),
      crearNodoConCapas('n2', 'publico', 'ajeno', ['sistema-educativo']),
      crearNodoConCapas('n3', 'publico', 'ajeno', ['sistema-cultural']),
    ]);

    const resultado = filtrarGrafoPorCapasQuintaDimension(grafo, { sistema: ['politico', 'educativo'] });
    expect(resultado.nodos.size).toBe(2);
    expect(resultado.nodos.has('n1')).toBe(true);
    expect(resultado.nodos.has('n2')).toBe(true);
    expect(resultado.nodos.has('n3')).toBe(false);
  });

  it('filtra por múltiples capas (OR entre capas)', () => {
    const grafo = crearGrafo([
      crearNodoConCapas('n1', 'publico', 'ajeno', ['sistema-politico']),
      crearNodoConCapas('n2', 'publico', 'ajeno', ['conciencia-individual']),
      crearNodoConCapas('n3', 'publico', 'ajeno', ['capacidades-creativas']),
    ]);

    const resultado = filtrarGrafoPorCapasQuintaDimension(grafo, { sistema: ['politico'], conciencia: ['individual'] });
    expect(resultado.nodos.size).toBe(2);
    expect(resultado.nodos.has('n1')).toBe(true);
    expect(resultado.nodos.has('n2')).toBe(true);
    expect(resultado.nodos.has('n3')).toBe(false);
  });

  it('devuelve grafo vacío si el observador no ve nada válido', () => {
    const grafo = crearGrafo([
      crearNodoConCapas('privado-ajeno', 'privado', 'ajeno', ['sistema-politico']),
    ]);

    const resultado = filtrarGrafoPorCapasQuintaDimension(grafo, { sistema: ['politico'] }, observador);
    expect(resultado.nodos.size).toBe(0);
  });

  it('el dueño ve todos sus nodos sin importar el filtro de capas', () => {
    const observadorDueño = crearObservador('yo');
    const grafo = crearGrafo([
      crearNodoConCapas('n1', 'privado', 'yo', ['sistema-politico']),
      crearNodoConCapas('n2', 'contactos', 'yo', ['conciencia-individual']),
      crearNodoConCapas('n3', 'publico', 'yo', ['capacidades-creativas']),
    ]);

    const resultado = filtrarGrafoPorCapasQuintaDimension(grafo, { sistema: ['politico'] }, observadorDueño);
    expect(resultado.nodos.size).toBe(1);
    expect(resultado.nodos.has('n1')).toBe(true);
  });

  it('filtra por múltiples capas de diferente categoría con coincidencia múltiple', () => {
    const grafo = crearGrafo([
      crearNodoConCapas('n1', 'publico', 'ajeno', ['sistema-politico', 'conciencia-individual']),
      crearNodoConCapas('n2', 'publico', 'ajeno', ['sistema-educativo', 'conciencia-colectiva']),
      crearNodoConCapas('n3', 'publico', 'ajeno', ['capacidades-creativas', 'capacidades-tecnicas']),
    ]);

    const resultado = filtrarGrafoPorCapasQuintaDimension(grafo, {
      sistema: ['politico', 'educativo'],
      capacidades: ['creativas'],
    });
    expect(resultado.nodos.size).toBe(3);
    expect(resultado.nodos.has('n1')).toBe(true);
    expect(resultado.nodos.has('n2')).toBe(true);
    expect(resultado.nodos.has('n3')).toBe(true);
  });

  it('con filtro vacío devuelve todos los nodos visibles del observador', () => {
    const grafo = crearGrafo([
      crearNodoConCapas('n1', 'publico', 'ajeno', ['sistema-politico']),
      crearNodoConCapas('n2', 'contactos', 'ajeno', ['conciencia-individual']),
    ]);

    const resultado = filtrarGrafoPorCapasQuintaDimension(grafo, {}, observador);
    expect(resultado.nodos.size).toBe(2);
  });
});
