import type { FilaVariacion, TipoVariacion } from "../../variaciones/datos";
import type { AlcanceNodo, Arista, Nodo } from "../modelo";
import type { Observador } from "../alcance";
import type { Fuente } from "./tipos";

const CAPA_BASE = "variaciones";

function idVariacion(fila: FilaVariacion): string {
  return `var:${fila.id}`;
}

function idClaveAncla(fila: FilaVariacion): string {
  return `clave:${fila.clave}`;
}

export function construirNodosVariaciones(
  filas: readonly FilaVariacion[],
  observador: Observador,
  ahora: number,
): { nodos: Map<string, Nodo>; aristas: Arista[] } {
  const nodos = new Map<string, Nodo>();
  const aristas: Arista[] = [];

  const arista = (de: string, a: string, tipo: string, intensidad: number) =>
    aristas.push({ de, a, tipo, t: ahora, intensidad });

  const filasMap = new Map<string, FilaVariacion>();
  for (const f of filas) {
    filasMap.set(f.id, f);
  }

  // Nodos de ancla por clave única
  const clavesUnicas = new Set<string>();
  for (const f of filas) {
    if (!clavesUnicas.has(f.clave)) {
      clavesUnicas.add(f.clave);
      const ancla = {
        id: idClaveAncla(f),
        tipo: "capa" as const,
        titulo: `Variaciones: ${f.clave}`,
        formato: "cualquiera" as const,
        ref: `/variaciones?clave=${encodeURIComponent(f.clave)}`,
        alcance: "publico" as AlcanceNodo,
        dueno: f.autor,
        capas: [CAPA_BASE, f.familia],
        t_creado: ahora,
        t_actividad: ahora,
        peso: 1.0,
        etiquetas: [f.clave],
      };
      nodos.set(ancla.id, ancla);
    }
  }

  // Nodos de variación por fila
  for (const f of filas) {
    const nodo: Nodo = {
      id: idVariacion(f),
      tipo: "variacion" as const,
      titulo: f.titulo,
      formato: "cualquiera" as const,
      ref: `/variaciones?clave=${encodeURIComponent(f.clave)}`,
      alcance: "publico" as AlcanceNodo,
      dueno: f.autor,
      capas: ["variaciones", f.familia],
      t_creado: ahora,
      t_actividad: ahora,
      peso: Math.min(1, (f.usos ?? 0) / 100),
      etiquetas: [...(f.etiquetas ?? []), f.tema ?? ""].filter(Boolean),
    };

    if (visiblePara(nodo, observador)) {
      nodos.set(nodo.id, nodo);
    }

    // Arista 'variacion' que une la variación al ancla de su clave
    const anclaId = idClaveAncla(f);
    if (nodos.has(anclaId)) {
      arista(nodo.id, anclaId, "variacion", 0.8);
    }

    // Arista 'deriva' si de_variacion apunta a una fila presente
    if (f.de_variacion) {
      const madre = filasMap.get(f.de_variacion);
      if (madre && nodos.has(idVariacion(madre))) {
        arista(nodo.id, idVariacion(madre), "deriva", 0.8);
      }
    }
  }

  // Filtrar aristas para que solo existan entre nodos existentes
  const aristasFiltradas = aristas.filter(
    (a) => nodos.has(a.de) && nodos.has(a.a)
  );

  return { nodos, aristas: aristasFiltradas };
}

export function crearFuenteVariaciones(
  cargar?: (o: Observador) => Promise<FilaVariacion[]>,
): Fuente {
  const suscriptores = new Set<(e: { tipo: string; datos: unknown }) => void>();
  const porDefecto = async (o: Observador): Promise<FilaVariacion[]> => {
    return [];
  };
  return {
    id: "variaciones",
    capa: "variaciones",
    leer: async (observador) => {
      const filas = cargar ? await cargar(observador) : await porDefecto(observador);
      const { nodos, aristas } = construirNodosVariaciones(filas, observador, Date.now());
      for (const cb of suscriptores) cb({ tipo: "fuente_leida", datos: { fuenteId: "variaciones", nodos: nodos.size } });
      return { nodos, aristas };
    },
    suscribir: (cb) => {
      suscriptores.add(cb);
      return () => void suscriptores.delete(cb);
    },
  };
}

function visiblePara(nodo: Nodo, observador: Observador): boolean {
  if (nodo.dueno === observador.id) {
    return true;
  }
  if (nodo.alcance === "publico") {
    return true;
  }
  return false;
}