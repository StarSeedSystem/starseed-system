'use client';

/**
 * Perspectiva relativa del Multiverso 5D (MV1125S). El universo se centra en quien mira:
 * yo, mi grupo, mi comunidad o una neurona. Cambiar de perspectiva NUNCA amplía lo visible:
 * solo recorta y enfoca un grafo que ya pasó por `podarGrafo` (privacidad del contrato).
 */

import { cn } from '@/lib/utils';
import type { Observador } from '@/lib/ramas4d/alcance';
import { podarGrafo } from '@/lib/ramas4d/alcance';
import type { Grafo4D, Nodo } from '@/lib/ramas4d/modelo';

export type Perspectiva = 'yo' | 'grupo' | 'comunidad' | 'neurona';

export const PERSPECTIVAS: readonly { id: Perspectiva; rotulo: string; ayuda: string }[] = [
  { id: 'yo', rotulo: 'Yo', ayuda: 'Tu estrella y lo que gira a su alrededor' },
  { id: 'grupo', rotulo: 'Mi grupo', ayuda: 'La constelación de tus grupos' },
  { id: 'comunidad', rotulo: 'Mi comunidad', ayuda: 'Tus comunidades y su red' },
  { id: 'neurona', rotulo: 'Una neurona', ayuda: 'Lo que vive en este aparato' },
];

export interface ContextoPerspectiva {
  /** Id de la persona que mira. */
  uid: string;
  grupos?: readonly string[];
  comunidades?: readonly string[];
  /** Id de la neurona (aparato) desde la que se mira. */
  neuronaId?: string;
}

/** Quién mira, para podar: la perspectiva no cambia los permisos, solo el foco. */
export function observadorDe(ctx: ContextoPerspectiva): Observador {
  return { id: ctx.uid, grupos: ctx.grupos, comunidades: ctx.comunidades };
}

/** Ids de dueño que forman el centro de la perspectiva. Vacío = no hay centro propio. */
export function centrosDe(perspectiva: Perspectiva, ctx: ContextoPerspectiva): string[] {
  switch (perspectiva) {
    case 'yo':
      return ctx.uid ? [ctx.uid] : [];
    case 'grupo':
      return [...(ctx.grupos ?? [])];
    case 'comunidad':
      return [...(ctx.comunidades ?? [])];
    case 'neurona':
      return ctx.neuronaId ? [ctx.neuronaId] : [];
  }
}

function esDelCentro(nodo: Nodo, centros: ReadonlySet<string>): boolean {
  return centros.has(nodo.dueno) || centros.has(nodo.id) || centros.has(nodo.ref);
}

/**
 * Recorta el grafo a los nodos del centro y a sus vecinos hasta `saltos` aristas.
 * Sin centro propio devuelve el grafo podado completo (el universo sigue vivo, no vacío).
 */
export function enfocarPerspectiva(
  grafo: Grafo4D,
  perspectiva: Perspectiva,
  ctx: ContextoPerspectiva,
  saltos = 2
): Grafo4D {
  const visible = podarGrafo(grafo, observadorDe(ctx));
  const centros = new Set(centrosDe(perspectiva, ctx));
  if (centros.size === 0) return visible;

  const alcanzados = new Set<string>();
  for (const [id, nodo] of visible.nodos) {
    if (esDelCentro(nodo, centros)) alcanzados.add(id);
  }
  if (alcanzados.size === 0) return visible;

  let frontera = new Set(alcanzados);
  for (let paso = 0; paso < saltos; paso++) {
    const siguiente = new Set<string>();
    for (const arista of visible.aristas) {
      if (frontera.has(arista.de) && !alcanzados.has(arista.a)) siguiente.add(arista.a);
      if (frontera.has(arista.a) && !alcanzados.has(arista.de)) siguiente.add(arista.de);
    }
    for (const id of siguiente) alcanzados.add(id);
    frontera = siguiente;
    if (frontera.size === 0) break;
  }

  const nodos = new Map<string, Nodo>();
  for (const id of alcanzados) {
    const nodo = visible.nodos.get(id);
    if (nodo) nodos.set(id, nodo);
  }
  const ramas = new Map<string, string[]>();
  for (const [padre, hijos] of visible.ramas) {
    if (!nodos.has(padre)) continue;
    const vivos = hijos.filter((h) => nodos.has(h));
    if (vivos.length > 0) ramas.set(padre, vivos);
  }
  return {
    nodos,
    aristas: visible.aristas.filter((a) => nodos.has(a.de) && nodos.has(a.a)),
    ramas,
  };
}

/** Perspectivas con centro real (las demás se muestran, pero avisan que no hay foco propio). */
export function perspectivasConCentro(ctx: ContextoPerspectiva): Perspectiva[] {
  return PERSPECTIVAS.filter((p) => centrosDe(p.id, ctx).length > 0).map((p) => p.id);
}

interface SelectorPerspectivaProps {
  valor: Perspectiva;
  onCambiar: (perspectiva: Perspectiva) => void;
  disponibles?: readonly Perspectiva[];
  className?: string;
}

export function SelectorPerspectiva({ valor, onCambiar, disponibles, className }: SelectorPerspectivaProps) {
  return (
    <div role="radiogroup" aria-label="Perspectiva" className={cn('flex flex-wrap gap-1.5', className)}>
      {PERSPECTIVAS.map(({ id, rotulo, ayuda }) => {
        const activa = id === valor;
        const sinCentro = disponibles ? !disponibles.includes(id) : false;
        return (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={activa}
            title={sinCentro ? `${ayuda} (aún sin datos propios: se ve todo lo que ya puedes ver)` : ayuda}
            onClick={() => onCambiar(id)}
            className={cn(
              'min-h-9 cursor-pointer rounded-full border px-3 py-1 text-xs transition-colors duration-200',
              activa
                ? 'border-primary bg-primary text-primary-foreground'
                : 'border-border bg-card text-foreground hover:bg-accent',
              sinCentro && !activa && 'text-muted-foreground'
            )}
          >
            {rotulo}
          </button>
        );
      })}
    </div>
  );
}
