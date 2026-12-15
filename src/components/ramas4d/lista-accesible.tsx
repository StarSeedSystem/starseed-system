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

function nodosRaiz(grafo: Grafo4D): Nodo[] {
  const hijos = new Set<string>();
  for (const hijosIds of grafo.ramas.values()) {
    for (const h of hijosIds) hijos.add(h);
  }
  return [...grafo.nodos.values()].filter((n) => !hijos.has(n.id));
}

function hijosDe(grafo: Grafo4D, nodoId: string): Nodo[] {
  const hijosIds = grafo.ramas.get(nodoId) ?? [];
  return hijosIds.map((id) => grafo.nodos.get(id)).filter((n): n is Nodo => n !== undefined);
}

export function ListaAccesible({ grafo, seleccionadoId, onSeleccionar, facetas }: ListaAccesibleProps) {
  const grafoFiltrado = useMemo(() => (facetas ? filtrarPorFacetas(grafo, facetas) : grafo), [grafo, facetas]);
  const raices = useMemo(() => nodosRaiz(grafoFiltrado), [grafoFiltrado]);
  const [expandidos, setExpandidos] = useState<Set<string>>(new Set());
  const [focoActual, setFocoActual] = useState<string | null>(null);
  const itemsRef = useRef<Map<string, HTMLLIElement>>(new Map());

  const alternarExpandido = useCallback((id: string) => {
    setExpandidos((actual) => {
      const nuevo = new Set(actual);
      if (nuevo.has(id)) nuevo.delete(id);
      else nuevo.add(id);
      return nuevo;
    });
  }, []);

  const manejarTecla = useCallback(
    (event: React.KeyboardEvent, nodoId: string) => {
      const nodoActual = grafoFiltrado.nodos.get(nodoId);
      if (!nodoActual) return;

      const hijos = hijosDe(grafoFiltrado, nodoId);
      const tieneHijos = hijos.length > 0;

      switch (event.key) {
        case 'ArrowDown': {
          event.preventDefault();
          if (tieneHijos && expandidos.has(nodoId)) {
            const primerHijo = hijos[0];
            setFocoActual(primerHijo.id);
            itemsRef.current.get(primerHijo.id)?.focus();
          } else {
            const siguientes = [...grafoFiltrado.nodos.keys()];
            const idx = siguientes.indexOf(nodoId);
            if (idx < siguientes.length - 1) {
              const siguiente = siguientes[idx + 1];
              setFocoActual(siguiente);
              itemsRef.current.get(siguiente)?.focus();
            }
          }
          break;
        }
        case 'ArrowUp': {
          event.preventDefault();
          const siguientes = [...grafoFiltrado.nodos.keys()];
          const idx = siguientes.indexOf(nodoId);
          if (idx > 0) {
            const anterior = siguientes[idx - 1];
            setFocoActual(anterior);
            itemsRef.current.get(anterior)?.focus();
          }
          break;
        }
        case 'ArrowRight': {
          event.preventDefault();
          if (tieneHijos && !expandidos.has(nodoId)) {
            alternarExpandido(nodoId);
          } else if (tieneHijos && expandidos.has(nodoId)) {
            const primerHijo = hijos[0];
            setFocoActual(primerHijo.id);
            itemsRef.current.get(primerHijo.id)?.focus();
          }
          break;
        }
        case 'ArrowLeft': {
          event.preventDefault();
          if (tieneHijos && expandidos.has(nodoId)) {
            alternarExpandido(nodoId);
          } else {
            const ancestros = [...grafoFiltrado.ramas.entries()]
              .filter(([, h]) => h.includes(nodoId))
              .map(([p]) => p);
            if (ancestros.length > 0) {
              const padre = ancestros[0];
              setFocoActual(padre);
              itemsRef.current.get(padre)?.focus();
            }
          }
          break;
        }
        case 'Home': {
          event.preventDefault();
          if (raices.length > 0) {
            setFocoActual(raices[0].id);
            itemsRef.current.get(raices[0].id)?.focus();
          }
          break;
        }
        case 'End': {
          event.preventDefault();
          const todos = [...grafoFiltrado.nodos.keys()];
          if (todos.length > 0) {
            const ultimo = todos[todos.length - 1];
            setFocoActual(ultimo);
            itemsRef.current.get(ultimo)?.focus();
          }
          break;
        }
        case 'Enter':
        case ' ': {
          event.preventDefault();
          onSeleccionar(nodoId);
          break;
        }
      }
    },
    [grafoFiltrado, expandidos, raices, onSeleccionar, alternarExpandido]
  );

  function renderizarNodo(nodo: Nodo, nivel: number): React.ReactNode {
    const hijos = hijosDe(grafoFiltrado, nodo.id);
    const tieneHijos = hijos.length > 0;
    const expandido = expandidos.has(nodo.id);
    const seleccionado = seleccionadoId === nodo.id;
    const idRef = `treeitem-${nodo.id}`;

    return (
      <li
        key={nodo.id}
        ref={(el) => {
          if (el) itemsRef.current.set(nodo.id, el);
        }}
        id={idRef}
        role="treeitem"
        aria-level={nivel}
        aria-expanded={tieneHijos ? (expandido ? 'true' : 'false') : undefined}
        aria-selected={seleccionado}
        tabIndex={seleccionado ? 0 : -1}
        onKeyDown={(e) => manejarTecla(e, nodo.id)}
        onFocus={() => setFocoActual(nodo.id)}
        className={cn(
          'cursor-pointer select-none px-2 py-1 rounded transition-colors',
          'focus:outline-none focus-visible:ring-2 focus-visible:ring-ring',
          seleccionado && 'bg-accent text-accent-foreground'
        )}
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
          <span className="font-medium">{nodo.titulo}</span>
          <span className="text-xs text-muted-foreground">·</span>
          <span className="text-xs text-muted-foreground capitalize">{nodo.tipo}</span>
          <span className="text-xs text-muted-foreground">·</span>
          <span className="text-xs text-muted-foreground capitalize">{nodo.formato}</span>
        </div>
        {tieneHijos && expandido && (
          <ul role="group" className="pl-4" aria-label={`Hijos de ${nodo.titulo}`}>
            {hijos.map((hijo) => renderizarNodo(hijo, nivel + 1))}
          </ul>
        )}
      </li>
    );
  }

  if (grafoFiltrado.nodos.size === 0) {
    return (
      <div className="flex items-center justify-center p-8 text-muted-foreground" role="status">
        Todavía no hay nada que mostrar
      </div>
    );
  }

  return (
    <ul role="tree" className="w-full" aria-label="Lista accesible del Multiverso">
      {raices.map((raiz) => renderizarNodo(raiz, 1))}
    </ul>
  );
}