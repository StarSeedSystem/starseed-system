/**
 * Cómo se juntan las entradas de este aparato con las de la cuenta (PRB0102).
 * Puro: sin red, sin disco y sin React.
 */
import type { CalendarItem } from "@/contexts/calendar-context";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** uuid v4, también donde `crypto.randomUUID` no existe (páginas sin https). */
export function nuevoId(): string {
  const c = globalThis.crypto;
  if (typeof c?.randomUUID === "function") return c.randomUUID();
  const b = c.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/** Lo de las suscripciones .ics no se guarda en el aparato: lo rehace su conector. */
export function seGuardaAqui(it: CalendarItem): boolean {
  return !it.suscripcionId && it.layer !== "externa";
}

/** Tabla de la que viene una entrada; reconoce también lo guardado antes de existir `remoto`. */
export function origenRemoto(it: CalendarItem): CalendarItem["remoto"] {
  if (it.remoto) return it.remoto;
  if (it.id.startsWith("os-ev-")) return "os_events";
  if (it.id.startsWith("gov-deadline-") || it.id.startsWith("dem-")) return "proposals";
  if (UUID.test(it.id) && it.sourceRef === it.id) return "events";
  return undefined;
}

export interface LecturaRemota {
  /** false = `events` no se pudo leer: no se quita nada. */
  ok: boolean;
  uid: string | null;
  events: CalendarItem[];
  osEvents: CalendarItem[];
  proposals: CalendarItem[];
  borrados: ReadonlySet<string>;
  /** Entradas con un cambio subiendo ahora mismo. */
  enVuelo: ReadonlySet<string>;
}

export function fundirRemotos(prev: CalendarItem[], r: LecturaRemota): CalendarItem[] {
  const frescos = new Map<string, CalendarItem>();
  const meter = (items: CalendarItem[], remoto: NonNullable<CalendarItem["remoto"]>) => {
    for (const it of items) {
      if (!frescos.has(it.id) && !r.borrados.has(it.id)) frescos.set(it.id, { ...it, remoto });
    }
  };
  meter(r.events, "events");
  meter(r.osEvents, "os_events");
  meter(r.proposals, "proposals");

  const salida: CalendarItem[] = [];
  const puestos = new Set<string>();
  for (const it of prev) {
    if (puestos.has(it.id)) continue;
    const fresco = frescos.get(it.id);
    const manda = r.enVuelo.has(it.id) || (it.pendiente && it.pendiente.uid === r.uid);
    if (manda || (!fresco && (!origenRemoto(it) || !r.ok))) {
      salida.push(it);
      puestos.add(it.id);
    } else if (fresco) {
      salida.push(conAvisos(fresco, it, r.uid));
      puestos.add(it.id);
    }
    // Venía de la cuenta y ya no está: la borraron en otro aparato o se cambió de cuenta.
  }
  for (const [id, it] of frescos) {
    // En vuelo y sin estar en la lista: se está borrando.
    if (!puestos.has(id) && !r.enVuelo.has(id)) salida.push(conAvisos(it, undefined, r.uid));
  }
  // Una asamblea o votación que ya guardé en mi calendario no sale además como aviso de la agenda.
  const guardadas = new Set(salida.filter((it) => !it.id.startsWith("dem-")).map((it) => it.sourceRef).filter(Boolean));
  return salida.filter((it) => !(it.id.startsWith("dem-") && guardadas.has(it.sourceRef)));
}

/** Los avisos son de cada persona: los del dueño no suenan a los demás y los propios no se pierden. */
function conAvisos(fresco: CalendarItem, previo: CalendarItem | undefined, uid: string | null): CalendarItem {
  if (fresco.remoto !== "events" || !fresco.ownerId || fresco.ownerId !== uid) {
    return { ...fresco, reminders: previo?.reminders };
  }
  return {
    ...fresco,
    reminders: fresco.reminders?.map((a) => {
      const nota = a.label ?? previo?.reminders?.find((p) => p.id === a.id)?.label;
      return nota ? { ...a, label: nota } : a;
    }),
  };
}
