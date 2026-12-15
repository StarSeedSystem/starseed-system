import { visiblePara, type Observador } from "../alcance";
import type { Arista, Nodo } from "../modelo";
import type { Fuente } from "./tipos";
import type { FilaVariacion } from "@/lib/variaciones/datos";

export function construirNodosVariaciones(
  filas: FilaVariacion[],
  observador: Observador,
  ahora: number,
): { nodos: Map<string, Nodo>; aristas: Arista[] } {
  const nodos = new Map<string, Nodo>();
  const aristas: Arista[] = [];
  const claveAId = new Map<string, string>();
  const filaPorId = new Map<string, FilaVariacion>();

  for (const fila of filas) {
    filaPorId.set(fila.id, fila);
    const claveNodoId = `clave:${fila.clave}`;
    if (!claveAId.has(fila.clave)) {
      claveAId.set(fila.clave, claveNodoId);
    }
  }

  for (const fila of filas) {
    const nodo: Nodo = {
      id: `var:${fila.id}`,
      tipo: "variacion",
      titulo: fila.titulo,
      formato: "cualquiera",
      ref: `/variaciones?clave=${encodeURIComponent(fila.clave)}`,
      alcance: "publico",
      dueno: fila.autor,
      capas: ["variaciones", fila.familia],
      t_creado: ahora,
      t_actividad: ahora,
      peso: Math.min(1, fila.usos / 100),
      etiquetas: fila.etiquetas,
    };
    if (fila.tema) {
      nodo.tema = fila.tema;
    }
    if (visiblePara(nodo, observador)) {
      nodos.set(nodo.id, nodo);
    }
  }

  for (const [clave, claveNodoId] of claveAId.entries()) {
    const claveNodo: Nodo = {
      id: claveNodoId,
      tipo: "capa",
      titulo: clave,
      formato: "enlace",
      ref: `/variaciones?clave=${encodeURIComponent(clave)}`,
      alcance: "publico",
      dueno: "variaciones",
      capas: ["variaciones"],
      t_creado: ahora,
      t_actividad: ahora,
      peso: 0.6,
      etiquetas: [],
    };
    if (visiblePara(claveNodo, observador)) {
      nodos.set(claveNodo.id, claveNodo);
    }
  }

  for (const row of filas) {
    const varNodoId = `var:${row.id}`;
    const claveNodoId = `clave:${row.clave}`;
    if (nodos.has(varNodoId)) {
      aristas.push({
        de: varNodoId,
        a: claveNodoId,
        tipo: "variacion",
        t: ahora,
        intensidad: 0.8,
      });
    }
  }

  for (const row of filas) {
    if (row.de_variacion) {
      const hijaNodoId = `var:${row.id}`;
      const madreNodoId = `var:${row.de_variacion}`;
      if (nodos.has(hijaNodoId) && nodos.has(madreNodoId)) {
        aristas.push({
          de: hijaNodoId,
          a: madreNodoId,
          tipo: "deriva",
          t: ahora,
          intensidad: 0.7,
        });
      }
    }
  }

  return { nodos, aristas };
}

export function crearFuenteVariaciones(
  cargar?: (o: Observador) => Promise<FilaVariacion[]>,
): Fuente {
  const suscriptores = new Set<(e: { tipo: string; datos: unknown }) => void>();
  const porDefecto = async (): Promise<FilaVariacion[]> => [];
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