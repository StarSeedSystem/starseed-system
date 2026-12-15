'use client';

import { useCallback, useMemo, useRef, useState } from 'react';
import type { Grafo4D, Nodo } from '@/lib/ramas4d/modelo';
import { filtrarPorFacetas, type SeleccionFacetas } from '@/lib/ramas4d/facetas';
import { cn } from '@/lib/utils';

export interface ListaAccesibleProps {
  grafo: Grafo4D;
  seleccionadoId: string | null;
  onSeleccionar: (id: string | null) => void;
  facetas?: SeleccionFacetas;
}

interface NodoArbol {
  nodo: Nodo;
  hijos: NodoArbol[];
  nivel: number;
}

function construirArbol(grafo: Grafo4D): NodoArbol[] {
  const hijosMap = new Map<string, string[]>();
  for (const [padre, hijos] of grafo.ramas) {
    hijosMap.set(padre, hijos);
  }

  const todosLosHijos = new Set<string>();
  for (const hijos of hijosMap.values()) {
    for (const h of hijos) todosLosHijos.add(h);
  }

  const raices: string[] = [];
  for (const [id] of grafo.nodos) {
    if (!todosLosHijos.has(id)) raices.push(id);
  }

  function construir(nodoId: string, nivel: number): NodoArbol {
    const nodo = grafo.nodos.get(nodoId)!;
    const hijosIds = hijosMap.get(nodoId) ?? [];
    return {
      nodo,
      hijos: hijosIds.map((h) => construir(h, nivel + 1)),
      nivel,
    };
  }

  return raices.map((r) => construir(r, 1));
}

function aplanarArbol(arbol: NodoArbol[], expandidos: Set<string>): (NodoArbol & { padreId: string | null })[] {
  const resultado: (NodoArbol & { padreId: string | null })[] = [];

  function recorrer(nodos: NodoArbol[], padreId: string | null) {
    for (const n of nodos) {
      resultado.push({ ...n, padreId });
      if (padreId === null || expandidos.has(padreId)) {
        recorrer(n.hijos, n.nodo.id);
      }
    }
  }

  recorrer(arbol, null);
  return resultado;
}

export function ListaAccesible({ grafo, seleccionadoId, onSeleccionar, facetas }: ListaAccesibleProps) {
  const grafoFiltrado = useMemo(() => (facetas ? filtrarPorFacetas(grafo, facetas) : grafo), [grafo, facetas]);
  const arbol = useMemo(() => construirArbol(grafoFiltrado), [grafoFiltrado]);

  const [expandidos, setExpandidos] = useState<Set<string>>(new Set());
  const [focoIndex, setFocoIndex] = useState(0);
  const itemsRef = useRef<(HTMLLIElement | null)[]>([]);

  const nodosPlanos = useMemo(() => aplanarArbol(arbol, expandidos), [arbol, expandidos]);

  const alternarExpandido = useCallback((id: string) => {
    setExpandidos((prev) => {
      const nuevo = new Set(prev);
      if (nuevo.has(id)) nuevo.delete(id);
      else nuevo.add(id);
      return nuevo;
    });
  }, []);

  const manejarTecla = useCallback(
    (e: React.KeyboardEvent, index: number) => {
      const total = nodosPlanos.length;
      if (total === 0) return;

      let nuevoIndex = index;
      let prevenir = false;

      switch (e.key) {
        case 'ArrowDown':
          nuevoIndex = Math.min(index + 1, total - 1);
          prevenir = true;
          break;
        case 'ArrowUp':
          nuevoIndex = Math.max(index - 1, 0);
          prevenir = true;
          break;
        case 'ArrowRight': {
          const item = nodosPlanos[index];
          if (item.hijos.length > 0 && !expandidos.has(item.nodo.id)) {
            alternarExpandido(item.nodo.id);
          }
          prevenir = true;
          break;
        }
        case 'ArrowLeft': {
          const item = nodosPlanos[index];
          if (expandidos.has(item.nodo.id)) {
            alternarExpandido(item.nodo.id);
          } else if (item.padreId) {
            const padreIndex = nodosPlanos.findIndex((n) => n.nodo.id === item.padreId);
            if (padreIndex >= 0) nuevoIndex = padreIndex;
          }
          prevenir = true;
          break;
        }
        case 'Home':
          nuevoIndex = 0;
          prevenir = true;
          break;
        case 'End':
          nuevoIndex = total - 1;
          prevenir = true;
          break;
        case 'Enter':
        case ' ': {
          const item = nodosPlanos[index];
          onSeleccionar(item.nodo.id);
          prevenir = true;
          break;
        }
      }

      if (prevenir) {
        e.preventDefault();
        if (nuevoIndex !== index) {
          setFocoIndex(nuevoIndex);
          itemsRef.current[nuevoIndex]?.focus();
        }
      }
    },
    [nodosPlanos, expandidos, alternarExpandido, onSeleccionar]
  );

  if (nodosPlanos.length === 0) {
    return <p className="text-sm text-muted-foreground" role="status">Todavía no hay nada que mostrar</p>;
  }

  return (
    <ul role="tree" className="space-y-1" aria-label="Lista accesible del Multiverso">
      {nodosPlanos.map((item, index) => {
        const tieneHijos = item.hijos.length > 0;
        const expandido = expandidos.has(item.nodo.id);
        const seleccionado = item.nodo.id === seleccionadoId;
        const indent = item.nivel * 1.5; // rem units for indentation

        return (
          <li
            key={item.nodo.id}
            ref={(el) => { itemsRef.current[index] = el; }}
            role="treeitem"
            aria-level={item.nivel}
            aria-expanded={tieneHijos ? expandido : undefined}
            aria-selected={seleccionado}
            tabIndex={index === focoIndex ? 0 : -1}
            onKeyDown={(e) => manejarTecla(e, index)}
            onFocus={() => setFocoIndex(index)}
            className={cn(
              'cursor-pointer rounded-md px-2 py-1 text-sm transition-colors',
              'focus:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              seleccionado && 'bg-accent text-accent-foreground',
              'hover:bg-accent/50'
            )}
            style={{ paddingLeft: `${indent}rem` }}
          >
            <div className="flex items-center gap-2">
              {tieneHijos && (
                <span
                  className={cn(
                    'inline-flex items-center justify-center w-5 h-5 text-xs transition-transform',
                    expandido && 'rotate-90'
                  )}
                  aria-hidden="true"
                >
                  ▸
                </span>
              )}
              <span className="font-medium">{item.nodo.titulo}</span>
              <span className="text-xs text-muted-foreground">{item.nodo.tipo}</span>
              <span className="text-xs text-muted-foreground">{item.nodo.formato}</span>
            </div>
          </li>
        );
      })}
    </ul>
  );
}