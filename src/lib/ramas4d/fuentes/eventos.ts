import type { Observador } from "../alcance";
import type { Arista, Nodo } from "../modelo";
import type { Fuente } from "./tipos";
import { idNodoEntidad } from "./entidades";

/** Subconjunto de `CalendarItem` (src/lib/events) que el motor necesita. */
export interface EventoEntrada {
  id: string;
  title: string;
  /** AAAA-MM-DD */
  date: string;
  time?: string;
  layer?: string;
  visibility: string;
  tags?: string[];
  createdAt?: string;
  /** Entidad (grupo, página, comunidad) que organiza el evento, si se sabe. */
  entidadId?: string;
}

function esPublico(v: string): boolean {
  return v === "publico" || v === "red";
}

export function mapearEventoANodo(e: EventoEntrada, observador: Observador): Nodo {
  const inicio = Date.parse(`${e.date}T${e.time ?? "00:00"}:00`);
  const creado = e.createdAt ? Date.parse(e.createdAt) : NaN;
  const publico = esPublico(e.visibility);
  return {
    id: `evento:${e.id}`,
    tipo: "evento",
    titulo: e.title,
    formato: "enlace",
    ref: `/evento/${e.id}`,
    // Lo no público es de quien lo ve en su calendario: la fuente solo trae lo suyo.
    alcance: publico ? "publico" : "privado",
    dueno: publico ? "sistema" : observador.id,
    capas: ["eventos", e.layer ?? "general"],
    t_creado: Number.isFinite(creado) ? creado : Number.isFinite(inicio) ? inicio : 0,
    t_actividad: Number.isFinite(inicio) ? inicio : 0,
    peso: 0.6,
    etiquetas: [e.layer ?? "general", ...(e.tags ?? [])],
  };
}

export function construirEventos(
  eventos: readonly EventoEntrada[],
  observador: Observador
): { nodos: Map<string, Nodo>; aristas: Arista[] } {
  const nodos = new Map<string, Nodo>();
  const aristas: Arista[] = [];
  for (const e of eventos) {
    const nodo = mapearEventoANodo(e, observador);
    nodos.set(nodo.id, nodo);
    if (e.entidadId && nodo.alcance === "publico") {
      aristas.push({ de: idNodoEntidad(e.entidadId), a: nodo.id, tipo: "contiene", t: nodo.t_creado, intensidad: 0.7 });
    }
  }
  return { nodos, aristas };
}

async function cargarEventosDelOS(): Promise<EventoEntrada[]> {
  const { listEvents } = await import("@/lib/events/events-store");
  return listEvents();
}

export function crearFuenteEventos(
  cargar: () => Promise<EventoEntrada[]> = cargarEventosDelOS
): Fuente {
  const suscriptores = new Set<(evento: { tipo: string; datos: unknown }) => void>();
  return {
    id: "eventos",
    capa: "eventos",
    leer: async (observador) => {
      const grafo = construirEventos(await cargar(), observador);
      for (const cb of suscriptores) {
        try {
          cb({ tipo: "fuente_leida", datos: { fuenteId: "eventos", nodos: grafo.nodos.size } });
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

export const fuenteEventos = crearFuenteEventos();
