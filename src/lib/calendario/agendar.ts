// Pure mapping function: given an item and origen, returns a CalendarItem with the correct layer.
// This function has NO side effects - no network, no disk, no React hooks.
// It can be tested vitest without a provider mounted.
import type { CalendarItem, CalendarLayer } from "@/contexts/calendar-context";

export type Origen = "proyectos" | "eventos" | "asambleas" | "votaciones" | "recordatorios" | "widgets" | "astraura";

export interface AgendarItem {
  title: string;
  description?: string;
  date: string;
  time?: string;
  layer?: CalendarLayer;
  visibility?: "publico" | "privado" | "red";
  location?: string;
  attendees?: number;
  capacity?: number;
  urgent?: boolean;
  priority?: "baja" | "normal" | "alta";
  tags?: string[];
  recurrence?: "none" | "daily" | "weekly" | "monthly" | "yearly";
  sourceRef?: string;
  /** Avisos del evento (minutos antes, tipo, etiqueta). */
  reminders?: { leadMinutes: number; type: "recordatorio" | "alarma"; label?: string }[];
}

export interface AgendarResult {
  item: CalendarItem;
  /** The layer assigned based on origen, useful for testing/verification */
  assignedLayer: CalendarLayer;
}

/** Mapea un origen string a la capa correspondiente del calendario.
 *  Esta es una función PURE: entrada → salida, sin red, sin disco, sin hooks.
 *  Si el origen no está mapeado, devuelve 'personal' como capa por defecto. */
export function asignarLayer(origen: Origen): CalendarLayer {
  const mapa: Record<Origen, CalendarLayer> = {
    proyectos: "politica",
    eventos: "cultura",
    asambleas: "politica",
    votaciones: "politica",
    recordatorios: "recordatorios",
    widgets: "externa",
    astraura: "externa",
  };
  return mapa[origen] || "personal";
}

/** Crea un CalendarItem a partir de los datos y el origen.
 *  También es PURE: no tiene efectos secundarios, solo transforma entradas en salidas. */
export function crearItem(item: AgendarItem, origen: Origen): AgendarResult {
  const capa = asignarLayer(origen);
  const calendarItem: CalendarItem = {
    id: `cal-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    title: item.title,
    description: item.description,
    date: item.date,
    time: item.time,
    layer: item.layer ?? capa,
    visibility: item.visibility ?? "publico",
    location: item.location,
    attendees: item.attendees,
    capacity: item.capacity,
    urgent: item.urgent,
    priority: item.priority,
    tags: item.tags,
    recurrence: item.recurrence ?? "none",
    sourceRef: item.sourceRef,
    reminders: item.reminders?.map((r, i) => ({ id: `rmd-${Date.now()}-${i}`, ...r })),
    createdAt: new Date().toISOString(),
  };
  return { item: calendarItem, assignedLayer: capa };
}

/** Convierte un origen string al tipo Origen validado. */
export function validarOrigen(origen: string): Origen {
  const validos: Origen[] = ["proyectos", "eventos", "asambleas", "votaciones", "recordatorios", "widgets", "astraura"];
  const bajo = origen.toLowerCase() as Origen;
  return validos.includes(bajo) ? bajo : "proyectos" as Origen;
}

/** Función PURE que procesa la eliminación de un item de calendario.
 *  Valida el ID y retorna la información necesaria para que el proveedor
 *  elimine el item (llamando a removeItem en el contexto). No tiene efectos
 *  secundarios, solo transforma la entrada en la información de qué item remover. */
export function desagendar(id: string): { id: string; accion: "remover" } {
  const idLimpio = id?.trim() ?? "";
  return { id: idLimpio, accion: "remover" };
}

/** Nombre del evento personalizado para agendar. */
export const EVENTO_AGENDAR = "starseed:calendario:agendar";

/** Nombre del evento personalizado para desagendar. */
export const EVENTO_DESAGENDAR = "starseed:calendario:desagendar";

/** Detalle del evento de agendar. */
export interface AgendarEventDetail {
  item: CalendarItem;
  origen: Origen;
}

/** Detalle del evento de desagendar. */
export interface DesagendarEventDetail {
  id: string;
}

/**
 * Agenda un item emitiendo un evento del navegador que el proveedor escucha.
 * No escribe directamente en el store: delega al CalendarProvider vía evento.
 * Es la entrada única para TODO el OS (proyectos, eventos, gobernanza, recordatorios, widgets, astraura).
 */
export function agendar(item: AgendarItem, origen: Origen): void {
  if (typeof window === "undefined") return;
  const { item: calendarItem } = crearItem(item, origen);
  window.dispatchEvent(new CustomEvent<AgendarEventDetail>(EVENTO_AGENDAR, { detail: { item: calendarItem, origen } }));
}

/**
 * Desagenda un item emitiendo un evento del navegador que el proveedor escucha.
 * No elimina directamente del store: delega al CalendarProvider vía evento.
 */
export function desagendarConEvento(id: string): void {
  if (typeof window === "undefined") return;
  const { id: idLimpio } = desagendar(id);
  window.dispatchEvent(new CustomEvent<DesagendarEventDetail>(EVENTO_DESAGENDAR, { detail: { id: idLimpio } }));
}