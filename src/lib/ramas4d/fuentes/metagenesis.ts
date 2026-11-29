import { visiblePara, type Observador } from "../alcance";
import type { Arista, Nodo } from "../modelo";
import type { Fuente } from "./tipos";
import type { EntradaPlantillaMetagenesis } from "../plantillas/metagenesis";

/** Solo lectura de lo que MetaGenesis ya publica. Lo que no se sabe queda en «sin_dato». */
export type EntradaMetagenesisFuente = Required<
  Pick<EntradaPlantillaMetagenesis, "olas" | "tareas" | "agentes" | "medios" | "suenos" | "publicaciones">
>;

export const ENTRADA_METAGENESIS_VACIA: EntradaMetagenesisFuente = {
  olas: [], tareas: [], agentes: [], medios: [], suenos: [], publicaciones: [],
};

const ESTADO_TAREA_INTENSIDAD: Record<string, number> = {
  en_curso: 1, cola: 0.4, integrada: 0.7, bloqueada: 0.2, sin_dato: 0.1,
};

/** Grafo de MetaGenesis: es del procomún (todo StarSeed), las publicaciones llevan su propio alcance. */
export function construirNodosMetagenesis(
  e: EntradaMetagenesisFuente,
  observador: Observador,
  ahora: number,
): { nodos: Map<string, Nodo>; aristas: Arista[] } {
  const nodos = new Map<string, Nodo>();
  const aristas: Arista[] = [];
  const nodo = (id: string, tipo: string, titulo: string, ref: string, peso: number, etiquetas: string[], alcance: Nodo["alcance"] = "publico"): void => {
    const n: Nodo = {
      id, tipo, titulo, formato: "flujo", ref, alcance, dueno: "sistema", capas: ["metagenesis", tipo],
      t_creado: ahora, t_actividad: ahora, peso, etiquetas,
    };
    if (visiblePara(n, observador)) nodos.set(id, n);
  };
  const arista = (de: string, a: string, tipo: string, intensidad: number) =>
    aristas.push({ de, a, tipo, t: ahora, intensidad });

  nodo("mg:nucleo", "proceso", "MetaGenesis", "/genesis", 1.5, ["nucleo"]);
  for (const o of e.olas) {
    nodo(`ola:${o.id}`, "ola", o.titulo, `/genesis?ola=${encodeURIComponent(o.id)}`, 1, [o.estado]);
    arista("mg:nucleo", `ola:${o.id}`, "contiene", 0.9);
  }
  for (const m of e.medios) {
    nodo(`medio:${m.id}`, "capa", m.nombre, "/genesis", 0.8, [m.tipo]);
    arista("mg:nucleo", `medio:${m.id}`, "usa", 0.6);
  }
  for (const t of e.tareas) {
    nodo(`tarea:${t.id}`, "tarea", t.titulo, `/genesis?tarea=${encodeURIComponent(t.id)}`, 0.6, [t.estado]);
    arista(`ola:${t.olaId}`, `tarea:${t.id}`, "contiene", ESTADO_TAREA_INTENSIDAD[t.estado] ?? 0.1);
    for (const d of t.dependeDe ?? []) arista(`tarea:${d}`, `tarea:${t.id}`, "prerrequisito", 0.5);
    if (t.medioId) arista(`tarea:${t.id}`, `medio:${t.medioId}`, "usa", 0.4);
  }
  for (const a of e.agentes) {
    nodo(`agente:${a.id}`, "agente", a.nombre, "/genesis", 0.7, [a.tipo, a.modelo]);
    arista(`agente:${a.id}`, `medio:${a.medioId}`, "usa", 0.5);
    if (a.tareaActualId) arista(`agente:${a.id}`, `tarea:${a.tareaActualId}`, "participa", 1);
  }
  for (const s of e.suenos) {
    nodo(`sueno:${s.id}`, "propuesta", s.titulo, "/genesis", 0.5, [s.area]);
    arista("mg:nucleo", `sueno:${s.id}`, "deriva", 0.3);
  }
  for (const p of e.publicaciones) {
    nodo(`pub:${p.id}`, "publicacion", p.titulo, "/genesis", 0.5, [p.tipo, p.estado], p.alcance);
    for (const f of p.fuenteIds) arista(`pub:${p.id}`, `ola:${f}`, "cita", 0.4);
  }
  return { nodos, aristas: aristas.filter((a) => nodos.has(a.de) && nodos.has(a.a)) };
}

export function crearFuenteMetagenesis(
  cargar?: (o: Observador) => Promise<EntradaMetagenesisFuente>,
): Fuente {
  const suscriptores = new Set<(ev: { tipo: string; datos: unknown }) => void>();
  return {
    id: "metagenesis",
    capa: "metagenesis",
    leer: async (observador) => {
      const entrada = cargar ? await cargar(observador) : ENTRADA_METAGENESIS_VACIA;
      const { nodos, aristas } = construirNodosMetagenesis(entrada, observador, Date.now());
      for (const cb of suscriptores) cb({ tipo: "fuente_leida", datos: { fuenteId: "metagenesis", nodos: nodos.size } });
      return { nodos, aristas };
    },
    suscribir: (cb) => {
      suscriptores.add(cb);
      return () => void suscriptores.delete(cb);
    },
  };
}
