import type { Observador } from "../alcance";
import type { AlcanceNodo, Arista, Nodo } from "../modelo";
import type { Fuente } from "./tipos";

/** Lo mínimo que el motor necesita de una entidad (grupo, página, partido, E.F., asamblea, comunidad, evento). */
export interface EntidadEntrada {
  id: string;
  tipo: string;
  nombre: string;
  descripcion?: string;
  miembros?: number;
  href: string;
  alcance?: AlcanceNodo;
  dueno?: string;
  etiquetas?: string[];
}

export const idNodoEntidad = (id: string): string => `ent:${id}`;
export const idNodoObservador = (id: string): string => `usuario:${id}`;

export function mapearEntidadANodo(e: EntidadEntrada, ahora: number): Nodo {
  const alcance = e.alcance ?? "publico";
  return {
    id: idNodoEntidad(e.id),
    tipo: "entidad",
    titulo: e.nombre,
    formato: "web",
    ref: e.href,
    alcance,
    // Una entidad de grupo o comunidad se ve por pertenencia: su id es el dueño.
    dueno: e.dueno ?? (alcance === "publico" ? "sistema" : e.id),
    capas: ["entidades", e.tipo],
    t_creado: ahora,
    t_actividad: ahora,
    peso: Math.min(1, 0.5 + Math.log10(Math.max(1, e.miembros ?? 1)) / 6),
    tema: e.tipo,
    etiquetas: [e.tipo, ...(e.etiquetas ?? [])],
  };
}

export function nodoObservador(id: string, ahora: number): Nodo {
  return {
    id: idNodoObservador(id),
    tipo: "neurona",
    titulo: "Yo",
    formato: "enlace",
    ref: "/perfil",
    alcance: "privado",
    dueno: id,
    capas: ["entidades", "yo"],
    t_creado: ahora,
    t_actividad: ahora,
    peso: 1,
    etiquetas: ["yo"],
  };
}

export function construirEntidades(
  entidades: readonly EntidadEntrada[],
  observador: Observador,
  ahora: number
): { nodos: Map<string, Nodo>; aristas: Arista[] } {
  const nodos = new Map<string, Nodo>();
  const aristas: Arista[] = [];
  const miembroDe = new Set<string>([
    ...Array.from(observador.grupos ?? []),
    ...Array.from(observador.comunidades ?? []),
  ]);
  const yo = idNodoObservador(observador.id);
  for (const e of entidades) {
    const nodo = mapearEntidadANodo(e, ahora);
    nodos.set(nodo.id, nodo);
    if (miembroDe.has(e.id)) {
      if (!nodos.has(yo)) nodos.set(yo, nodoObservador(observador.id, ahora));
      aristas.push({ de: yo, a: nodo.id, tipo: "participa", t: ahora, intensidad: 1 });
    }
  }
  return { nodos, aristas };
}

async function cargarEntidadesDelOS(): Promise<EntidadEntrada[]> {
  const [{ samplePages, sampleGroups }, { pageHref, groupHref }] = await Promise.all([
    import("@/data/sample-entities"),
    import("@/lib/entity-links"),
  ]);
  return [
    ...samplePages.map((p) => ({
      id: p.id,
      tipo: p.kind === "comunidad" ? "comunidad" : "pagina",
      nombre: p.title,
      descripcion: p.description,
      miembros: p.members,
      href: pageHref(p),
      etiquetas: p.tags,
    })),
    ...sampleGroups.map((g) => ({
      id: g.id,
      tipo: g.kind === "asamblea" ? "asamblea" : "grupo",
      nombre: g.name,
      descripcion: g.description,
      miembros: g.members,
      href: groupHref(g),
    })),
  ];
}

export function crearFuenteEntidades(
  cargar: () => Promise<EntidadEntrada[]> = cargarEntidadesDelOS
): Fuente {
  const suscriptores = new Set<(evento: { tipo: string; datos: unknown }) => void>();
  return {
    id: "entidades",
    capa: "entidades",
    leer: async (observador) => {
      const grafo = construirEntidades(await cargar(), observador, Date.now());
      for (const cb of suscriptores) {
        try {
          cb({ tipo: "fuente_leida", datos: { fuenteId: "entidades", nodos: grafo.nodos.size } });
        } catch {
          // un suscriptor roto no frena la lectura
        }
      }
      return grafo;
    },
    suscribir: (callback) => {
      suscriptores.add(callback);
      return () => {
        suscriptores.delete(callback);
      };
    },
  };
}

export const fuenteEntidades = crearFuenteEntidades();
