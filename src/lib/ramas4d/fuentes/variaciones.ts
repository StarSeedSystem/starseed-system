import { visiblePara, type Observador } from "../alcance";
import type { Arista, Nodo } from "../modelo";
import type { Fuente } from "./tipos";
import type { FilaVariacion } from "@/lib/variaciones/datos";

const CAPA_BASE = "variaciones";

export function construirNodosVariaciones(
  filas: readonly FilaVariacion[],
  observador: Observador,
  ahora: number,
): { nodos: Map<string, Nodo>; aristas: Arista[] } {
  const nodos = new Map<string, Nodo>();
  const aristas: Arista[] = [];

  const clavesUnicas = new Set(filas.map((f) => f.clave));
  for (const clave of clavesUnicas) {
    const familia = clave.split(":")[0] || "general";
    const ancla: Nodo = {
      id: `clave:${clave}`,
      tipo: "capa",
      titulo: clave,
      formato: "flujo",
      ref: `/variaciones?clave=${encodeURIComponent(clave)}`,
      alcance: "publico",
      dueno: "sistema",
      capas: [CAPA_BASE, familia],
      t_creado: ahora,
      t_actividad: ahora,
      peso: 0.8,
      etiquetas: [],
    };
    if (visiblePara(ancla, observador)) {
      nodos.set(ancla.id, ancla);
    }
  }

  const filasPorId = new Map(filas.map((f) => [f.id, f]));

  for (const fila of filas) {
    const idNodo = `var:${fila.id}`;
    const peso = Math.min(1, fila.usos / 100);
    const nodo: Nodo = {
      id: idNodo,
      tipo: "variacion",
      titulo: fila.titulo,
      formato: "cualquiera",
      ref: `/variaciones?clave=${encodeURIComponent(fila.clave)}`,
      alcance: "publico",
      dueno: fila.autor,
      capas: [CAPA_BASE, fila.familia],
      t_creado: ahora,
      t_actividad: ahora,
      peso,
      tema: fila.tema ?? undefined,
      etiquetas: [...fila.etiquetas],
    };
    if (visiblePara(nodo, observador)) {
      nodos.set(nodo.id, nodo);
    }
  }

  const arista = (de: string, a: string, tipo: string, intensidad: number) => {
    if (nodos.has(de) && nodos.has(a)) {
      aristas.push({ de, a, tipo, t: ahora, intensidad });
    }
  };

  for (const fila of filas) {
    const idNodo = `var:${fila.id}`;
    if (!nodos.has(idNodo)) continue;

    const anclaId = `clave:${fila.clave}`;
    if (nodos.has(anclaId)) {
      arista(idNodo, anclaId, "variacion", 0.9);
    }

    if (fila.de_variacion && filasPorId.has(fila.de_variacion)) {
      const madreId = `var:${fila.de_variacion}`;
      if (nodos.has(madreId)) {
        arista(idNodo, madreId, "deriva", 0.8);
      }
    }
  }

  return { nodos, aristas };
}

export function crearFuenteVariaciones(
  cargar?: (o: Observador) => Promise<FilaVariacion[]>,
): Fuente {
  const suscriptores = new Set<(e: { tipo: string; datos: unknown }) => void>();

  return {
    id: "variaciones",
    capa: "variaciones",
    leer: async (observador) => {
      const filas = cargar ? await cargar(observador) : [];
      const { nodos, aristas } = construirNodosVariaciones(filas, observador, Date.now());
      for (const cb of suscriptores) {
        cb({ tipo: "fuente_leida", datos: { fuenteId: "variaciones", nodos: nodos.size } });
      }
      return { nodos, aristas };
    },
    suscribir: (cb) => {
      suscriptores.add(cb);
      return () => void suscriptores.delete(cb);
    },
  };
}

export const fuenteVariaciones = crearFuenteVariaciones();
