import type { Observador } from "../alcance";
import type { Arista, Nodo } from "../modelo";
import type { Fuente } from "./tipos";
import type { FilaVariacion } from "@/lib/variaciones/datos";

const CAPA_BASE = "variaciones";

/** Identificador de nodo de una variación. */
const idVariacion = (id: string) => `var:${id}`;

/** Identificador del nodo ancla de una clave (el elemento con sus variaciones). */
const idAncla = (clave: string) => `clave:${clave}`;

/** Referencia pública: la ventana de variaciones de esa clave, sin contenido. */
const refDe = (clave: string) => `/variaciones?clave=${encodeURIComponent(clave)}`;

/**
 * Nodo ancla de una clave: uno por clave distinta, con la familia de su primera variación.
 */
function anclaDe(fila: FilaVariacion, ahora: number, nodos: Map<string, Nodo>): Nodo {
  const id = idAncla(fila.clave);
  const existente = nodos.get(id);
  if (existente) return existente;
  const ancla: Nodo = {
    id,
    tipo: "capa",
    titulo: `Variaciones de ${fila.clave}`,
    formato: "cualquiera",
    ref: refDe(fila.clave),
    alcance: "publico",
    dueno: "sistema",
    capas: [CAPA_BASE, fila.familia],
    t_creado: ahora,
    t_actividad: ahora,
    peso: 0.6,
    etiquetas: ["ancla"],
  };
  nodos.set(id, ancla);
  return ancla;
}

export function construirNodosVariaciones(
  filas: readonly FilaVariacion[],
  observador: Observador,
  ahora: number,
): { nodos: Map<string, Nodo>; aristas: Arista[] } {
  const nodos = new Map<string, Nodo>();
  const aristas: Arista[] = [];
  for (const fila of filas) {
    const ancla = anclaDe(fila, ahora, nodos);
    const nodo: Nodo = {
      id: idVariacion(fila.id),
      tipo: "variacion",
      titulo: fila.titulo,
      formato: "cualquiera",
      ref: refDe(fila.clave),
      alcance: "publico",
      dueno: fila.autor,
      capas: [CAPA_BASE, fila.familia],
      t_creado: ahora,
      t_actividad: ahora,
      peso: Math.min(1, fila.usos / 100),
      etiquetas: [...fila.etiquetas],
    };
    if (fila.tema) nodo.tema = fila.tema;
    nodos.set(nodo.id, nodo);
    aristas.push({ de: nodo.id, a: ancla.id, tipo: "variacion", t: ahora, intensidad: 0.8 });
    if (fila.de_variacion) {
      aristas.push({ de: nodo.id, a: idVariacion(fila.de_variacion), tipo: "deriva", t: ahora, intensidad: 0.7 });
    }
  }
  return { nodos, aristas: aristas.filter((a) => nodos.has(a.de) && nodos.has(a.a)) };
}

export function crearFuenteVariaciones(
  cargar?: (o: Observador) => Promise<FilaVariacion[]>,
): Fuente {
  const suscriptores = new Set<(e: { tipo: string; datos: unknown }) => void>();
  return {
    id: "variaciones",
    capa: "variaciones",
    leer: async (observador) => {
      if (!cargar) return { nodos: new Map<string, Nodo>(), aristas: [] };
      const { nodos, aristas } = construirNodosVariaciones(await cargar(observador), observador, Date.now());
      for (const cb of suscriptores) {
        cb({ tipo: "fuente_leida", datos: { fuenteId: "variaciones", nodos: nodos.size } });
      }
      return { nodos, aristas };
    },
    suscribir: (cb) => {
      suscriptores.add(cb);
      return () => {
        suscriptores.delete(cb);
      };
    },
  };
}
