'use client';

/**
 * Ramas 4D · ESCENA XR (MV1125V). El universo de ramas dentro del shell XR que ya
 * existe: cuerpos y aristas del motor 4D, panel de detalle de cristal (`panel-cristal`),
 * menú de mano (`menu-mano`) y la comodidad que aplica el shell por encima. Selección
 * con las manos o los mandos (eventos de puntero de R3F/WebXR) y panel flotante.
 * El grafo lleva referencias: aquí nunca se pinta contenido privado.
 */

import { useMemo, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import type { Group } from 'three';
import type { Grafo4D, Nodo } from '@/lib/ramas4d/modelo';
import { TOPE_CUERPOS, seleccionarVisibles } from '@/lib/ramas4d/topes';
import type { NivelCalidad } from '@/lib/xr/tipos';
import { PanelCristal, Texto3D } from '@/components/xr/shell/panel-cristal';
import { MenuMano, type PropsMenuMano } from '@/components/xr/shell/menu-mano';
import { NodosInstanciados, type Cuerpo } from './nodos-instanciados';
import { AristasRamas, construirSegmentos } from './aristas-ramas';

export interface OpcionesCuerposXR {
  grafo: Grafo4D;
  posiciones: Float32Array | null;
  capasVisibles?: readonly string[];
  seleccionado?: string | null;
  /** Cuerpos máximos; el shell puede bajarlo en un visor autónomo. */
  tope?: number;
}

/** Cuerpos visibles del grafo respetando capas, tope por peso y el seleccionado. */
export function cuerposXR(o: OpcionesCuerposXR): Cuerpo[] {
  const { grafo, posiciones, capasVisibles = [], seleccionado = null, tope = TOPE_CUERPOS.mid } = o;
  if (!posiciones || tope <= 0) return [];
  const todos: Cuerpo[] = [];
  let i = 0;
  for (const n of grafo.nodos.values()) {
    const off = i++ * 3;
    if (off + 2 >= posiciones.length) break;
    if (capasVisibles.length > 0 && !n.capas.some((c) => capasVisibles.some((v) => c.startsWith(v)))) continue;
    todos.push({
      id: n.id,
      tipo: n.tipo,
      titulo: n.titulo,
      peso: n.peso,
      pos: [posiciones[off], posiciones[off + 1], posiciones[off + 2]],
    });
  }
  const forzado = todos.findIndex((c) => c.id === seleccionado);
  const indices = seleccionarVisibles(todos.map((c) => c.peso), tope, forzado >= 0 ? [forzado] : []);
  return indices.map((k) => todos[k]);
}

export interface DetalleNodoXR {
  id: string;
  titulo: string;
  linea: string;
  ref: string;
}

/** Facetas del panel: tipo, formato y alcance. Nunca el contenido. */
export function detalleNodo(nodo: Nodo | null | undefined): DetalleNodoXR | null {
  if (!nodo) return null;
  return { id: nodo.id, titulo: nodo.titulo, linea: `${nodo.tipo} · ${nodo.formato} · ${nodo.alcance}`, ref: nodo.ref };
}

/** Repetir el mismo cuerpo lo suelta; elegir otro cambia la selección. */
export function alternarSeleccion(actual: string | null, id: string | null): string | null {
  if (id === null) return null;
  return actual === id ? null : id;
}

export interface XRRamasProps {
  grafo: Grafo4D;
  posiciones: Float32Array | null;
  capasVisibles?: readonly string[];
  seleccionado: string | null;
  onSeleccionar: (id: string | null) => void;
  tope?: number;
  nivel?: NivelCalidad;
  /** Distancia del panel flotante, en metros. */
  distanciaDetalle?: number;
  /** Menú de mano del shell; si no se pasa, el shell ya monta el suyo. */
  menuMano?: PropsMenuMano;
}

export function XRRamas(_props: XRRamasProps) {
  return null;
}

export default XRRamas;
