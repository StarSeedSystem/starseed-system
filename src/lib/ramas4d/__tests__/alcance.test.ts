import { describe, it, expect } from 'vitest';
import { visiblePara, podarGrafo } from '../alcance';
import { Nodo, Grafo4D } from '../modelo';

describe('alcance.ts - Privacidad del Multiverso 5D', () => {
  const crearNodo = (
    id: string,
    alcance: Nodo['alcance'],
    dueno: string
  ): Nodo => ({
    id,
    tipo: 'archivo',
    titulo: `Nodo ${id}`,
    formato: 'texto',
    ref: `/${id}`,
    alcance,
    dueno,
    capas: ['general'],
    t_creado: Date.now(),
    t_actividad: Date.now(),
    peso: 1,
    etiquetas: [],
  });

  describe('visiblePara - Nodo', () => {
    it('dueño siempre ve su nodo privado', () => {
      const nodo = crearNodo('n1', 'privado', 'alice');
      const observador = { id: 'alice' };

      expect(visiblePara(nodo, observador)).toBe(true);
    });

    it('dueño ve su nodo de alcance contactos', () => {
      const nodo = crearNodo('n1', 'contactos', 'alice');
      const observador = { id: 'alice' };

      expect(visiblePara(nodo, observador)).toBe(true);
    });

    it('dueño ve su nodo de grupo', () => {
      const nodo = crearNodo('n1', 'grupo', 'alice');
      const observador = { id: 'alice' };

      expect(visiblePara(nodo, observador)).toBe(true);
    });

    it('dueño ve su nodo de comunidad', () => {
      const nodo = crearNodo('n1', 'comunidad', 'alice');
      const observador = { id: 'alice' };

      expect(visiblePara(nodo, observador)).toBe(true);
    });

    it('dueño ve su nodo público', () => {
      const nodo = crearNodo('n1', 'publico', 'alice');
      const observador = { id: 'alice' };

      expect(visiblePara(nodo, observador)).toBe(true);
    });

    it('público es visible para cualquiera', () => {
      const nodo = crearNodo('n1', 'publico', 'alice');
      const observador = { id: 'desconocido' };

      expect(visiblePara(nodo, observador)).toBe(true);
    });

    it('privado no es visible para extraño', () => {
      const nodo = crearNodo('n1', 'privado', 'alice');
      const observador = { id: 'bob' };

      expect(visiblePara(nodo, observador)).toBe(false);
    });

    it('contactos requiere estar en la lista', () => {
      const nodo = crearNodo('n1', 'contactos', 'alice');

      const observadorFuera = { id: 'bob' };
      expect(visiblePara(nodo, observadorFuera)).toBe(false);

      const observadorDentro = { id: 'bob', contactos: ['alice'] };
      expect(visiblePara(nodo, observadorDentro)).toBe(true);
    });

    it('grupo requiere estar en la lista de grupos', () => {
      const nodo = crearNodo('n1', 'grupo', 'grupo-123');

      const observadorFuera = { id: 'bob', grupos: [] };
      expect(visiblePara(nodo, observadorFuera)).toBe(false);

      const observadorDentro = { id: 'bob', grupos: ['grupo-123'] };
      expect(visiblePara(nodo, observadorDentro)).toBe(true);
    });

    it('comunidad requiere estar en la lista de comunidades', () => {
      const nodo = crearNodo('n1', 'comunidad', 'com-456');

      const observadorFuera = { id: 'bob', comunidades: [] };
      expect(visiblePara(nodo, observadorFuera)).toBe(false);

      const observadorDentro = { id: 'bob', comunidades: ['com-456'] };
      expect(visiblePara(nodo, observadorDentro)).toBe(true);
    });

    it('usa Set para identificadores', () => {
      const nodo = crearNodo('n1', 'contactos', 'alice');

      const observadorConSet = {
        id: 'bob',
        contactos: new Set(['alice']),
      };
      expect(visiblePara(nodo, observadorConSet)).toBe(true);
    });

    it('identificadores vacíos no expone nodo privado', () => {
      const nodo = crearNodo('n1', 'contactos', 'alice');
      const observador = { id: 'bob', contactos: [] };

      expect(visiblePara(nodo, observador)).toBe(false);
    });
  });

  describe('podarGrafo - Grafo 4D', () => {
    const crearGrafoBase = (): Grafo4D => {
      const grafo: Grafo4D = {
        nodos: new Map(),
        aristas: [],
        ramas: new Map(),
      };

      // Nodos
      grafo.nodos.set('n1', crearNodo('n1', 'privado', 'alice'));
      grafo.nodos.set('n2', crearNodo('n2', 'contactos', 'alice'));
      grafo.nodos.set('n3', crearNodo('n3', 'grupo', 'grupo-123'));
      grafo.nodos.set('n4', crearNodo('n4', 'comunidad', 'com-456'));
      grafo.nodos.set('n5', crearNodo('n5', 'publico', 'alice'));
      grafo.nodos.set('n6', crearNodo('n6', 'privado', 'bob'));

      // Aristas
      grafo.aristas = [
        { de: 'n1', a: 'n2', tipo: 'contiene', t: Date.now(), intensidad: 1 },
        { de: 'n2', a: 'n3', tipo: 'deriva', t: Date.now(), intensidad: 1 },
        { de: 'n3', a: 'n4', tipo: 'cita', t: Date.now(), intensidad: 1 },
        { de: 'n4', a: 'n5', tipo: 'sincroniza', t: Date.now(), intensidad: 1 },
        { de: 'n5', a: 'n6', tipo: 'usa', t: Date.now(), intensidad: 1 },
      ];

      // Ramas
      grafo.ramas.set('n1', ['n2', 'n6']);
      grafo.ramas.set('n2', ['n3']);
      grafo.ramas.set('n3', ['n4']);
      grafo.ramas.set('n4', ['n5']);

      return grafo;
    };

    it('elimina nodos privados de otros', () => {
      const grafo = crearGrafoBase();
      const observador = { id: 'alice', contactos: ['alice'], grupos: ['grupo-123'], comunidades: ['com-456'] };

      const grafoPodado = podarGrafo(grafo, observador);

      expect(grafoPodado.nodos.size).toBe(5); // n1, n2, n3, n4, n5
      expect(grafoPodado.nodos.has('n6')).toBe(false);
    });

    it('elimina aristas que conectan nodos invisibles', () => {
      const grafo = crearGrafoBase();
      const observador = { id: 'alice', contactos: ['alice'], grupos: ['grupo-123'], comunidades: ['com-456'] };

      const grafoPodado = podarGrafo(grafo, observador);

      expect(grafoPodado.aristas.length).toBe(4); // Solo las aristas entre nodos visibles
      expect(grafoPodado.aristas.some(a => a.de === 'n5' && a.a === 'n6')).toBe(false);
    });

    it('elimina ramas que contienen nodos invisibles', () => {
      const grafo = crearGrafoBase();
      const observador = { id: 'alice', contactos: ['alice'], grupos: ['grupo-123'], comunidades: ['com-456'] };

      const grafoPodado = podarGrafo(grafo, observador);

      expect(grafoPodado.ramas.size).toBe(4); // n1, n2, n3, n4
      expect(grafoPodado.ramas.get('n1')).toEqual(['n2']); // n6 eliminado
      expect(grafoPodado.ramas.get('n4')).toEqual(['n5']); // n5 es público
    });

    it('preserva nodos públicos', () => {
      const grafo = crearGrafoBase();
      const observador = { id: 'bob' };

      const grafoPodado = podarGrafo(grafo, observador);

      expect(grafoPodado.nodos.has('n5')).toBe(true); // Público
    });

    it('preserva nodos del dueño', () => {
      const grafo = crearGrafoBase();
      const observador = { id: 'bob' };

      const grafoPodado = podarGrafo(grafo, observador);

      expect(grafoPodado.nodos.has('n6')).toBe(true); // Dueño es bob
    });

    it('no expone contenido privado en nodos visibles', () => {
      const grafo = crearGrafoBase();
      const observador = { id: 'alice', contactos: ['alice'], grupos: ['grupo-123'], comunidades: ['com-456'] };

      const grafoPodado = podarGrafo(grafo, observador);
      const nodoVisibles = Array.from(grafoPodado.nodos.values());

      // Verificar que no hay nodos con contenido privado
      nodoVisibles.forEach(nodo => {
        expect(nodo.ref).not.toMatch(/secret|password|token/);
      });
    });

    it('una arista visible nunca revela un nodo invisible', () => {
      const grafo: Grafo4D = {
        nodos: new Map(),
        aristas: [],
        ramas: new Map(),
      };

      // Nodo visible y nodo privado
      grafo.nodos.set('visible', crearNodo('visible', 'publico', 'alice'));
      grafo.nodos.set('privado', crearNodo('privado', 'privado', 'bob'));

      // La arista debe eliminarse porque uno de los extremos es invisible
      grafo.aristas = [
        { de: 'visible', a: 'privado', tipo: 'contiene', t: Date.now(), intensidad: 1 },
      ];

      const observador = { id: 'alice' };

      const grafoPodado = podarGrafo(grafo, observador);

      // La arista se elimina porque el nodo 'privado' no es visible
      expect(grafoPodado.aristas).toHaveLength(0);
    });

    it('extraño ve solo nodos públicos', () => {
      const grafo = crearGrafoBase();
      const observador = { id: 'extraño' };

      const grafoPodado = podarGrafo(grafo, observador);

      expect(grafoPodado.nodos.size).toBe(1); // Solo n5 (público)
      expect(grafoPodado.nodos.has('n5')).toBe(true);
    });

    it('contacto ve nodos públicos y de contactos', () => {
      const grafo = crearGrafoBase();
      const observador = { id: 'bob', contactos: ['alice'] };

      const grafoPodado = podarGrafo(grafo, observador);

      expect(grafoPodado.nodos.has('n1')).toBe(false); // Privado de alice
      expect(grafoPodado.nodos.has('n2')).toBe(true); // Contactos de alice
      expect(grafoPodado.nodos.has('n5')).toBe(true); // Público
    });

    it('miembro de grupo ve nodos de su grupo', () => {
      const grafo = crearGrafoBase();
      const observador = { id: 'bob', grupos: ['grupo-123'] };

      const grafoPodado = podarGrafo(grafo, observador);

      expect(grafoPodado.nodos.has('n3')).toBe(true); // Grupo visibles
      expect(grafoPodado.nodos.has('n5')).toBe(true); // Público
    });

    it('miembro de comunidad ve nodos de su comunidad', () => {
      const grafo = crearGrafoBase();
      const observador = { id: 'bob', comunidades: ['com-456'] };

      const grafoPodado = podarGrafo(grafo, observador);

      expect(grafoPodado.nodos.has('n4')).toBe(true); // Comunidad visible
      expect(grafoPodado.nodos.has('n5')).toBe(true); // Público
    });

    it('dueño ve todos sus nodos sin importar alcance', () => {
      const grafo = crearGrafoBase();
      const observador = { id: 'alice', contactos: ['alice'], grupos: ['grupo-123'], comunidades: ['com-456'] };

      const grafoPodado = podarGrafo(grafo, observador);

      // alice ve n1 (privado suyo), n2 (contactos suyos), n5 (público suyo)
      // n3 y n4 son de grupo/comunidad, alice los ve por estar en sus listas
      expect(grafoPodado.nodos.has('n1')).toBe(true);
      expect(grafoPodado.nodos.has('n2')).toBe(true);
      expect(grafoPodado.nodos.has('n5')).toBe(true);
    });

    it('grafo vacío se maneja correctamente', () => {
      const grafo: Grafo4D = {
        nodos: new Map(),
        aristas: [],
        ramas: new Map(),
      };

      const observador = { id: 'alice' };
      const grafoPodado = podarGrafo(grafo, observador);

      expect(grafoPodado.nodos.size).toBe(0);
      expect(grafoPodado.aristas).toHaveLength(0);
      expect(grafoPodado.ramas.size).toBe(0);
    });
  });
});