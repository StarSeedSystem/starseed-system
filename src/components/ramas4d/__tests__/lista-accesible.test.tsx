import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import "@testing-library/jest-dom/vitest";
import { crearGrafo, anadirNodo, type Grafo4D, type Nodo } from '@/lib/ramas4d/modelo';
import { filtrarPorFacetas, type SeleccionFacetas } from '@/lib/ramas4d/facetas';
import { ListaAccesible } from '../lista-accesible';

function nodoBase(overrides: Partial<Nodo> = {}): Nodo {
  return {
    id: 'test',
    tipo: 'archivo',
    titulo: 'Test',
    formato: 'texto',
    ref: '/test',
    alcance: 'publico',
    dueno: 'yo',
    capas: [],
    t_creado: Date.now(),
    t_actividad: Date.now(),
    peso: 1,
    etiquetas: [],
    ...overrides,
  };
}

function grafoConRaizEHijos(): Grafo4D {
  const grafo = crearGrafo();
  anadirNodo(grafo, nodoBase({ id: 'raiz', titulo: 'Raíz', tipo: 'carpeta' }));
  anadirNodo(grafo, nodoBase({ id: 'hijo1', titulo: 'Hijo 1', tipo: 'archivo' }));
  anadirNodo(grafo, nodoBase({ id: 'hijo2', titulo: 'Hijo 2', tipo: 'archivo' }));
  grafo.ramas.set('raiz', ['hijo1', 'hijo2']);
  return grafo;
}

function grafoVacio(): Grafo4D {
  return crearGrafo();
}

beforeAll(() => {
  (globalThis as { ResizeObserver?: unknown }).ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  Element.prototype.hasPointerCapture ??= () => false;
  Element.prototype.releasePointerCapture ??= () => {};
  Element.prototype.scrollIntoView ??= () => {};
  window.matchMedia ??= ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, onchange: null, dispatchEvent: () => false })) as unknown as typeof window.matchMedia;
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('ListaAccesible', () => {
  describe('criterio 1: pinta treeitem con aria-level correcto', () => {
    it('con 3 nodos (1 raíz, 2 hijos) pinta 3 treeitem con aria-level 1 y 2', () => {
      const grafo = grafoConRaizEHijos();
      const onSeleccionar = vi.fn();
      render(<ListaAccesible grafo={grafo} seleccionadoId={null} onSeleccionar={onSeleccionar} />);

      const treeItems = screen.getAllByRole('treeitem');
      expect(treeItems).toHaveLength(3);

      const raiz = screen.getByText('Raíz').closest('[role="treeitem"]')!;
      expect(raiz).toHaveAttribute('aria-level', '1');

      const hijo1 = screen.getByText('Hijo 1').closest('[role="treeitem"]')!;
      expect(hijo1).toHaveAttribute('aria-level', '2');

      const hijo2 = screen.getByText('Hijo 2').closest('[role="treeitem"]')!;
      expect(hijo2).toHaveAttribute('aria-level', '2');
    });
  });

  describe('criterio 2: ArrowDown mueve el foco al hijo', () => {
    it('ArrowDown sobre la raíz mueve el foco al primer hijo', async () => {
      const grafo = grafoConRaizEHijos();
      const onSeleccionar = vi.fn();
      const user = userEvent.setup();
      render(<ListaAccesible grafo={grafo} seleccionadoId={null} onSeleccionar={onSeleccionar} />);

      const raiz = screen.getByText('Raíz').closest('[role="treeitem"]') as HTMLElement;
      raiz.focus();
      expect(raiz).toHaveFocus();

      await user.keyboard('{ArrowDown}');
      const hijo1 = screen.getByText('Hijo 1').closest('[role="treeitem"]')!;
      expect(hijo1).toHaveFocus();
    });
  });

  describe('criterio 3: ArrowRight expande y ArrowLeft colapsa', () => {
    it('ArrowRight sobre un nodo con hijos lo expande (aria-expanded=true)', async () => {
      const grafo = grafoConRaizEHijos();
      const onSeleccionar = vi.fn();
      const user = userEvent.setup();
      render(<ListaAccesible grafo={grafo} seleccionadoId={null} onSeleccionar={onSeleccionar} />);

      const raiz = screen.getByText('Raíz').closest('[role="treeitem"]') as HTMLElement;
      raiz.focus();
      expect(raiz).toHaveAttribute('aria-expanded', 'false');

      await user.keyboard('{ArrowRight}');
      expect(raiz).toHaveAttribute('aria-expanded', 'true');
    });

    it('ArrowLeft sobre un nodo expandido lo colapsa (aria-expanded=false)', async () => {
      const grafo = grafoConRaizEHijos();
      const onSeleccionar = vi.fn();
      const user = userEvent.setup();
      render(<ListaAccesible grafo={grafo} seleccionadoId={null} onSeleccionar={onSeleccionar} />);

      const raiz = screen.getByText('Raíz').closest('[role="treeitem"]') as HTMLElement;
      raiz.focus();
      await user.keyboard('{ArrowRight}');
      expect(raiz).toHaveAttribute('aria-expanded', 'true');

      await user.keyboard('{ArrowLeft}');
      expect(raiz).toHaveAttribute('aria-expanded', 'false');
    });
  });

  describe('criterio 4: Enter/espacio llama onSeleccionar con el id', () => {
    it('Enter sobre un nodo llama onSeleccionar con su id', async () => {
      const grafo = grafoConRaizEHijos();
      const onSeleccionar = vi.fn();
      const user = userEvent.setup();
      render(<ListaAccesible grafo={grafo} seleccionadoId={null} onSeleccionar={onSeleccionar} />);

      const raiz = screen.getByText('Raíz').closest('[role="treeitem"]') as HTMLElement;
      raiz.focus();
      await user.keyboard('{Enter}');
      expect(onSeleccionar).toHaveBeenCalledWith('raiz');
    });

    it('Espacio sobre un nodo llama onSeleccionar con su id', async () => {
      const grafo = grafoConRaizEHijos();
      const onSeleccionar = vi.fn();
      const user = userEvent.setup();
      render(<ListaAccesible grafo={grafo} seleccionadoId={null} onSeleccionar={onSeleccionar} />);

      const hijo1 = screen.getByText('Hijo 1').closest('[role="treeitem"]') as HTMLElement;
      hijo1.focus();
      await user.keyboard(' ');
      expect(onSeleccionar).toHaveBeenCalledWith('hijo1');
    });
  });

  describe('criterio 5: con facetas que excluyen un nodo, ese nodo no aparece', () => {
    it('filtra nodos por faceta tipo y excluye los que no coinciden', () => {
      const grafo = grafoConRaizEHijos();
      const onSeleccionar = vi.fn();
      const facetas: SeleccionFacetas = { tipo: ['archivo'] };
      render(<ListaAccesible grafo={grafo} seleccionadoId={null} onSeleccionar={onSeleccionar} facetas={facetas} />);

      expect(screen.queryByText('Raíz')).not.toBeInTheDocument();
      expect(screen.getByText('Hijo 1')).toBeInTheDocument();
      expect(screen.getByText('Hijo 2')).toBeInTheDocument();

      const treeItems = screen.getAllByRole('treeitem');
      expect(treeItems).toHaveLength(2);
    });
  });

  describe('criterio 6: grafo vacío muestra mensaje', () => {
    it('un grafo vacío muestra "Todavía no hay nada que mostrar"', () => {
      const grafo = grafoVacio();
      const onSeleccionar = vi.fn();
      render(<ListaAccesible grafo={grafo} seleccionadoId={null} onSeleccionar={onSeleccionar} />);

      expect(screen.getByText('Todavía no hay nada que mostrar')).toBeInTheDocument();
      expect(screen.queryByRole('tree')).not.toBeInTheDocument();
    });
  });
});