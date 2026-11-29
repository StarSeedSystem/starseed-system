'use client';

/**
 * Recorrido guiado de Astraura por el Multiverso 5D (MV1125T): «explícame esta galaxia».
 * Vuela la cámara por paradas (el visor ya vuela al nodo seleccionado) y, si la IA de Astraura
 * está disponible, añade un texto por parada. Sin IA, el recorrido sigue con una descripción
 * calculada del grafo. Solo se mandan títulos, tipos y recuentos de lo que ya es visible.
 */

import { useCallback, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Compass, Loader2, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { Grafo4D, Nodo } from '@/lib/ramas4d/modelo';
import type { ChatMessage } from '@/ai/providers/types';

export const MAX_PARADAS = 7;
export const ESPERA_IA_MS = 20000;

export interface Parada {
  nodoId: string;
  titulo: string;
  /** Descripción calculada del grafo: siempre existe, haya IA o no. */
  base: string;
}

/** Vínculos de un nodo dentro del grafo visible. */
export function gradoDe(grafo: Grafo4D, id: string): number {
  let n = 0;
  for (const a of grafo.aristas) if (a.de === id || a.a === id) n += 1;
  return n;
}

/** Paradas del recorrido: lo de más peso, empezando por un cuerpo de cada tipo. */
export function elegirParadas(grafo: Grafo4D, max: number = MAX_PARADAS): Parada[] {
  const orden = [...grafo.nodos.values()].sort((a, b) => b.peso - a.peso || a.id.localeCompare(b.id));
  const vistos = new Set<string>();
  const primeros: Nodo[] = [];
  const resto: Nodo[] = [];
  for (const n of orden) {
    if (vistos.has(n.tipo)) resto.push(n);
    else {
      vistos.add(n.tipo);
      primeros.push(n);
    }
  }
  return [...primeros, ...resto].slice(0, Math.max(0, max)).map((n) => {
    const vinculos = gradoDe(grafo, n.id);
    const plural = vinculos === 1 ? 'vínculo' : 'vínculos';
    return {
      nodoId: n.id,
      titulo: n.titulo,
      base: `${n.titulo}: ${n.tipo} en formato ${n.formato}, con ${vinculos} ${plural}.`,
    };
  });
}

/** Mensajes para pedir a Astraura un texto breve por parada. */
export function mensajesRecorrido(paradas: readonly Parada[]): ChatMessage[] {
  const lista = paradas.map((p, i) => `${i + 1}. ${p.base}`).join('\n');
  return [
    {
      role: 'system',
      content:
        'Eres Astraura, la guía del Multiverso 5D de StarSeed. Explicas en español claro, en una o dos frases ' +
        'por parada, qué es cada cuerpo y por qué importa en la galaxia. No inventes datos que no estén en la lista.',
    },
    {
      role: 'user',
      content: `Explica estas paradas. Responde una línea por parada con el formato «número|texto».\n${lista}`,
    },
  ];
}

/** Separa la respuesta en un texto por parada («1|texto»); lo que falte queda en null. */
export function parsearTextos(respuesta: string, cuantas: number): (string | null)[] {
  const salida: (string | null)[] = Array.from({ length: cuantas }, () => null);
  for (const linea of respuesta.split('\n')) {
    const m = /^\s*(\d+)\s*\|\s*(.+?)\s*$/.exec(linea);
    if (!m) continue;
    const i = Number(m[1]) - 1;
    if (i >= 0 && i < cuantas && salida[i] === null) salida[i] = m[2];
  }
  return salida;
}

export type Generador = (mensajes: ChatMessage[], signal: AbortSignal) => Promise<string>;

/** IA de Astraura que ya existe en el OS (router gratis-primero). Carga perezosa. */
export const generarConAstraura: Generador = async (mensajes, signal) => {
  const { astrauraChat } = await import('@/ai/astraura/router');
  const res = await astrauraChat({ messages: mensajes, maxTokens: 700, temperature: 0.4, taskHint: 'chat', signal });
  return typeof res.content === 'string' ? res.content : '';
};

export interface RecorridoAstrauraProps {
  /** Lo que se ve ahora (ya podado por permisos y filtros). */
  grafo: Grafo4D;
  /** El visor vuela la cámara hacia el nodo seleccionado. */
  onSeleccionar: (id: string | null) => void;
  className?: string;
  /** Sustituible en pruebas y vistas previas. */
  generar?: Generador;
}

type Fase = 'inactivo' | 'recorriendo';

export default function RecorridoAstraura({ grafo, onSeleccionar, className, generar = generarConAstraura }: RecorridoAstrauraProps) {
  const [fase, setFase] = useState<Fase>('inactivo');
  const [paradas, setParadas] = useState<Parada[]>([]);
  const [textos, setTextos] = useState<(string | null)[]>([]);
  const [indice, setIndice] = useState(0);
  const [pensando, setPensando] = useState(false);
  const corte = useRef<AbortController | null>(null);

  const irA = useCallback(
    (i: number, lista: readonly Parada[]) => {
      setIndice(i);
      onSeleccionar(lista[i]?.nodoId ?? null);
    },
    [onSeleccionar]
  );

  const terminar = useCallback(() => {
    corte.current?.abort();
    setPensando(false);
    setFase('inactivo');
  }, []);

  const empezar = useCallback(async () => {
    const lista = elegirParadas(grafo);
    if (lista.length === 0) return;
    corte.current?.abort();
    const control = new AbortController();
    corte.current = control;
    setParadas(lista);
    setTextos(lista.map(() => null));
    setFase('recorriendo');
    setPensando(true);
    irA(0, lista);
    const espera = setTimeout(() => control.abort(), ESPERA_IA_MS);
    try {
      const respuesta = await generar(mensajesRecorrido(lista), control.signal);
      if (!control.signal.aborted) setTextos(parsearTextos(respuesta, lista.length));
    } catch {
      // Sin IA disponible: el recorrido sigue con la descripción calculada del grafo.
    } finally {
      clearTimeout(espera);
      if (corte.current === control) setPensando(false);
    }
  }, [grafo, generar, irA]);

  if (fase === 'inactivo') {
    return (
      <button
        type="button"
        onClick={() => void empezar()}
        disabled={grafo.nodos.size === 0}
        className={cn(
          'flex min-h-10 cursor-pointer items-center gap-2 rounded-lg border border-border bg-card px-3 text-sm text-foreground transition-colors duration-200 hover:bg-accent disabled:cursor-not-allowed disabled:opacity-50',
          className
        )}
      >
        <Compass className="h-4 w-4 text-primary" aria-hidden="true" /> Explícame esta galaxia
      </button>
    );
  }

  const parada = paradas[indice];
  const texto = textos[indice];
  const hayIA = textos.some((t) => t !== null);
  const ultima = indice >= paradas.length - 1;

  return (
    <div className={cn('rounded-lg border border-border bg-card p-3', className)} role="region" aria-label="Recorrido guiado de Astraura">
      <div className="flex items-start justify-between gap-2">
        <p className="text-xs font-medium text-primary">
          Parada {indice + 1} de {paradas.length}
        </p>
        <button
          type="button"
          onClick={terminar}
          aria-label="Terminar el recorrido"
          className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
      <p className="mt-1 text-sm font-medium text-foreground">{parada?.titulo}</p>
      <p className="mt-1 text-sm text-muted-foreground" aria-live="polite">
        {texto ?? parada?.base}
      </p>
      {pensando && (
        <p className="mt-1 flex items-center gap-1 text-xs text-muted-foreground" role="status">
          <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" /> Astraura está preparando la explicación…
        </p>
      )}
      {!pensando && !hayIA && (
        <p className="mt-1 text-xs text-muted-foreground">Recorrido sin texto de Astraura: ahora no hay una IA disponible.</p>
      )}
      <div className="mt-2 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => irA(indice - 1, paradas)}
          disabled={indice === 0}
          className="flex min-h-9 cursor-pointer items-center gap-1 rounded-lg border border-border px-3 text-sm text-foreground transition-colors hover:bg-accent disabled:cursor-not-allowed disabled:opacity-50"
        >
          <ChevronLeft className="h-4 w-4" aria-hidden="true" /> Anterior
        </button>
        <button
          type="button"
          onClick={() => (ultima ? terminar() : irA(indice + 1, paradas))}
          className="flex min-h-9 cursor-pointer items-center gap-1 rounded-lg border border-primary bg-primary px-3 text-sm text-primary-foreground transition-colors hover:opacity-90"
        >
          {ultima ? 'Terminar' : 'Siguiente'} {!ultima && <ChevronRight className="h-4 w-4" aria-hidden="true" />}
        </button>
      </div>
    </div>
  );
}
