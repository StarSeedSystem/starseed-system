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
  const clavesVistas = new Set<string>();

  const agregar = (n: Nodo) => {
    if (visiblePara(n, observador)) nodos.set(n.id, n);
  };

  for (const fila of filas) {
    const idNodo = `var:${fila.id}`;
    const peso = Math.min(1, (fila.usos ?? 0) / 100);
    const ref = `/variaciones?clave=${encodeURIComponent(fila.clave)}`;

    const nodo: Nodo = {
      id: idNodo,
      tipo: "variacion",
      titulo: fila.titulo,
      formato: "cualquiera",
      ref,
      alcance: "publico",
      dueno: fila.autor,
      capas: [CAPA_BASE, fila.familia],
      t_creado: Date.parse(fila.publicado_en) || ahora,
      t_actividad: Date.parse(fila.updated_at) || ahora,
      peso,
      etiquetas: [...(fila.etiquetas ?? []), fila.tipo],
      tema: fila.tema ?? undefined,
    };
    agregar(nodo);

    const idAncla = `clave:${fila.clave}`;
    if (!clavesVistas.has(fila.clave)) {
      clavesVistas.add(fila.clave);
      agregar({
        id: idAncla,
        tipo: "capa",
        titulo: fila.clave,
        formato: "flujo",
        ref,
        alcance: "publico",
        dueno: "sistema",
        capas: [CAPA_BASE, "claves"],
        t_creado: ahora,
        t_actividad: ahora,
        peso: 0.8,
        etiquetas: ["clave", fila.familia],
      });
    }
    aristas.push({ de: idNodo, a: idAncla, tipo: "variacion", t: ahora, intensidad: 0.9 });
  }

  const idsFilas = new Set(filas.map((f) => f.id));
  for (const fila of filas) {
    if (fila.de_variacion && idsFilas.has(fila.de_variacion)) {
      aristas.push({
        de: `var:${fila.id}`,
        a: `var:${fila.de_variacion}`,
        tipo: "deriva",
        t: ahora,
        intensidad: 0.8,
      });
    }
  }

  return { nodos, aristas: aristas.filter((a) => nodos.has(a.de) && nodos.has(a.a)) };
}

export function crearFuenteVariaciones(
  cargar?: (observador: Observador) => Promise<FilaVariacion[]>,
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