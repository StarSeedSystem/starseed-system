'use client';

import { useCallback, useMemo, useRef, useState } from 'react';
import type { Grafo4D, Nodo } from '@/lib/ramas4d/modelo';
import { filtrarPorFacetas, type SeleccionFacetas } from '@/lib/ramas4d/facetas';
import { cn } from '@/lib/utils';

export interface ListaAccesibleProps {
  grafo: Grafo4D;
  seleccionadoId: string | null;
  onSeleccionar: (id: string) => void;
  facetas?: SeleccionFacetas;
}

interface TreeNode {
  nodo: Nodo;
  hijos: TreeNode[];
  nivel: number;
  expandido: boolean;
}

function construirArbol(grafo: Grafo4D): TreeNode[] {
  const nodosMap = new Map<string, TreeNode>();
  const hijosMap = new Map<string, string[]>();

  for (const [padreId, hijos] of grafo.ramas) {
    hijosMap.set(padreId, hijos.filter((h) => grafo.nodos.has(h)));
  }

  const todosLosHijos = new Set<string>();
  for (const hijos of hijosMap.values()) {
    for (const h of hijos) todosLosHijos.add(h);
  }

  const raices = [...grafo.nodos.keys()].filter((id) => !todosLosHijos.has(id));

  function crearNodoArbol(id: string, nivel: number): TreeNode {
    const nodo = grafo.nodos.get(id)!;
    const hijosIds = hijosMap.get(id) ?? [];
    return {
      nodo,
      hijos: hijosIds.map((h) => crearNodoArbol(h, nivel + 1)),
      nivel,
      expandido: nivel === 1,
    };
  }

  return raices.map((id) => crearNodoArbol(id, 1));
}

function aplanarArbol(nodos: TreeNode[]): { nodo: TreeNode; indice: number; ruta: number[] }[] {
  const resultado: { nodo: TreeNode; indice: number; ruta: number[] }[] = [];
  let contador = 0;

  function recorrer(arr: TreeNode[], ruta: number[]) {
    for (let i = 0; i < arr.length; i++) {
      const n = arr[i];
      const rutaActual = [...ruta, i];
      resultado.push({ nodo: n, indice: contador++, ruta: rutaActual });
      if (n.expandido && n.hijos.length > 0) {
        recorrer(n.hijos, rutaActual);
      }
    }
  }

  recorrer(nodos, []);
  return resultado;
}

function obtenerNodoPorRuta(arbol: TreeNode[], ruta: number[]): TreeNode | null {
  let actual: TreeNode[] = arbol;
  let nodo: TreeNode | null = null;
  for (const idx of ruta) {
    if (idx >= 0 && idx < actual.length) {
      nodo = actual[idx];
      actual = nodo.hijos;
    } else {
      return null;
    }
  }
  return nodo ?? null;
}

function toggleExpandido(arbol: TreeNode[], ruta: number[]): TreeNode[] {
  return arbol.map((n, i) => {
    if (i === ruta[0]) {
      if (ruta.length === 1) {
        return { ...n, expandido: !n.expandido };
      }
      return {
        ...n,
        hijos: toggleExpandido(n.hijos, ruta.slice(1)),
      };
    }
    return n;
  });
}

export function ListaAccesible({ grafo, seleccionadoId, onSeleccionar, facetas }: ListaAccesibleProps) {
  const grafoFiltrado = useMemo(() => {
    if (facetas && Object.values(facetas).some((v) => v?.length)) {
      return filtrarPorFacetas(grafo, facetas);
    }
    return grafo;
  }, [grafo, facetas]);

  const arbol = useMemo(() => construirArbol(grafoFiltrado), [grafoFiltrado]);
  const nodosAplanados = useMemo(() => aplanarArbol(arbol), [arbol]);

  const [focoIndice, setFocoIndice] = useState(0);
  const contenedorRef = useRef<HTMLUListElement>(null);

  const manejarTecla = useCallback(
    (e: React.KeyboardEvent) => {
      if (nodosAplanados.length === 0) return;

      let nuevoIndice = focoIndice;

      switch (e.key) {
        case 'ArrowDown':
          e.preventDefault();
          nuevoIndice = Math.min(focoIndice + 1, nodosAplanados.length - 1);
          break;
        case 'ArrowUp':
          e.preventDefault();
          nuevoIndice = Math.max(focoIndice - 1, 0);
          break;
        case 'ArrowRight':
          e.preventDefault();
          {
            const item = nodosAplanados[focoIndice];
            if (item.nodo.hijos.length > 0 && !item.nodo.expandido) {
              const nuevoArbol = toggleExpandido(arbol, item.ruta);
              setFocoIndice(focoIndice);
            } else if (item.nodo.hijos.length > 0 && item.nodo.expandido) {
              nuevoIndice = Math.min(focoIndice + 1, nodosAplanados.length - 1);
            }
          }
          break;
        case 'ArrowLeft':
          e.preventDefault();
          {
            const item = nodosAplanados[focoIndice];
            if (item.nodo.hijos.length > 0 && item.nodo.expandido) {
              const nuevoArbol = toggleExpandido(arbol, item.ruta);
              setFocoIndice(focoIndice);
            } else if (item.ruta.length > 1) {
              const rutaPadre = item.ruta.slice(0, -1);
              const padreIdx = nodosAplanados.findIndex((n) => {
                if (n.ruta.length !== rutaPadre.length) return false;
                return n.ruta.every((v, i) => v === rutaPadre[i]);
              });
              if (padreIdx >= 0) nuevoIndice = padreIdx;
            }
          }
          break;
        case 'Home':
          e.preventDefault();
          nuevoIndice = 0;
          break;
        case 'End':
          e.preventDefault();
          nuevoIndice = nodosAplanados.length - 1;
          break;
        case 'Enter':
        case ' ':
          e.preventDefault();
          {
            const item = nodosAplanados[focoIndice];
            onSeleccionar(item.nodo.nodo.id);
          }
          break;
        default:
          return;
      }

      if (nuevoIndice !== focoIndice) {
        setFocoIndice(nuevoIndice);
      }
    },
    [arbol, focoIndice, nodosAplanados, onSeleccionar]
  );

  if (grafoFiltrado.nodos.size === 0) {
    return (
      <div className="flex h-full items-center justify-center p-6 text-sm text-muted-foreground" role="status">
        Todavía no hay nada que mostrar
      </div>
    );
  }

  return (
    <ul
      ref={contenedorRef}
      role="tree"
      aria-label="Lista accesible del Multiverso"
      className="w-full overflow-y-auto"
      onKeyDown={manejarTecla}
    >
      {nodosAplanados.map(({ nodo, indice }) => (
        <li
          key={nodo.nodo.id}
          role="treeitem"
          aria-level={nodo.nivel}
          aria-expanded={nodo.hijos.length > 0 ? nodo.expandido : undefined}
          aria-selected={nodo.nodo.id === seleccionadoId}
          tabIndex={indice === focoIndice ? 0 : -1}
          className={cn(
            'flex items-center gap-2 px-2 py-1.5 text-sm transition-colors',
            'cursor-pointer select-none',
            'focus:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2',
            nodo.nodo.id === seleccionadoId ? 'bg-accent text-accent-foreground' : 'hover:bg-accent/50',
            indice === focoIndice && nodo.nodo.id !== seleccionadoId && 'bg-accent/30'
          )}
          onClick={() => onSeleccionar(nodo.nodo.id)}
        >
          {nodo.hijos.length > 0 && (
            <span
              className={cn(
                'flex h-5 w-5 shrink-0 items-center justify-center text-xs transition-transform',
                nodo.expandido ? 'rotate-90' : 'rotate-0'
              )}
              aria-hidden="true"
            >
              ▸
            </span>
          )}
          <span className="font-medium truncate">{nodo.nodo.titulo}</span>
          <span className="text-xs text-muted-foreground shrink-0">{nodo.nodo.tipo}</span>
          <span className="text-xs text-muted-foreground shrink-0">{nodo.nodo.formato}</span>
        </li>
      ))}
    </ul>
  );
}