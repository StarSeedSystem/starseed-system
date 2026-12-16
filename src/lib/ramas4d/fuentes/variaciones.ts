import { visiblePara, type Observador } from "../alcance";
import { validarNodo, type Arista, type Nodo } from "../modelo";
import type { Fuente } from "./tipos";
import type { FilaVariacion } from "@/lib/variaciones/datos";

export function construirNodosVariaciones(
  filas: FilaVariacion[],
  observador: Observador,
  ahora: number,
): { nodos: Map<string, Nodo>; aristas: Arista[] } {
  const nodos = new Map<string, Nodo>();
  const aristas: Arista[] = [];
  const clavesVistas = new Set<string>();
  const filasPorId = new Map<string, FilaVariacion>();

  for (const fila of filas) {
    filasPorId.set(fila.id, fila);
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
      tema: fila.tema ?? undefined,
    };

    if (visiblePara(nodo, observador)) {
      if (!validarNodo(nodo).valido) continue;
      nodos.set(nodo.id, nodo);

      if (!clavesVistas.has(fila.clave)) {
        clavesVistas.add(fila.clave);
        const ancla: Nodo = {
          id: `clave:${fila.clave}`,
          tipo: "capa",
          titulo: fila.clave,
          formato: "texto",
          ref: `/variaciones?clave=${encodeURIComponent(fila.clave)}`,
          alcance: "publico",
          dueno: "sistema",
          capas: ["variaciones"],
          t_creado: ahora,
          t_actividad: ahora,
          peso: 0.5,
          etiquetas: ["clave"],
        };
        if (validarNodo(ancla).valido) {
          nodos.set(ancla.id, ancla);
        }
      }
    }
  }

  for (const [id, nodo] of nodos) {
    if (!nodo.id.startsWith("var:")) continue;
    const fila = filas.find((f) => `var:${f.id}` === nodo.id);
    if (!fila) continue;

    aristas.push({
      de: `clave:${fila.clave}`,
      a: nodo.id,
      tipo: "variacion",
      t: ahora,
      intensidad: 0.8,
    });

    if (fila.de_variacion) {
      const filaMadre = filasPorId.get(fila.de_variacion);
      if (filaMadre && nodos.has(`var:${fila.de_variacion}`)) {
        aristas.push({
          de: `var:${fila.de_variacion}`,
          a: nodo.id,
          tipo: "deriva",
          t: ahora,
          intensidad: 0.6,
        });
      }
    }
  }

  const aristasFiltradas = aristas.filter((a) => nodos.has(a.de) && nodos.has(a.a));

  return { nodos, aristas: aristasFiltradas };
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
        try {
          cb({ tipo: "fuente_leida", datos: { fuenteId: "variaciones", nodos: nodos.size } });
        } catch {
          // un suscriptor roto no frena la lectura
        }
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